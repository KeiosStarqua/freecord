//! Minimal client for the local Freenet node's native WebSocket API
//! (`/v1/contract/command?encodingProtocol=native`). The encoding is bincode of
//! `freenet_stdlib::client_api::ClientRequest` and `Result<HostResponse, ClientError>`,
//! the same wire format River's desktop app uses (`better-river/apps/river-app/src/rooms/socket.rs`).

use std::collections::HashMap;
use std::io::ErrorKind;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

use freenet_stdlib::client_api::{ClientError, ClientRequest, ContractRequest, ContractResponse, HostResponse};
use freenet_stdlib::prelude::{ContractKey, StateDelta, UpdateData};
use tungstenite::Message;
use tungstenite::client::IntoClientRequest;

use crate::crypto::Doc;

pub const DEFAULT_AUTHORITY: &str = "127.0.0.1:7509";
const READ_TIMEOUT: Duration = Duration::from_secs(30);
const WRITE_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_CHUNKS: u32 = 256;
const MAX_RESPONSE_BYTES: usize = 64 * 1024 * 1024;

type HostResult = Result<HostResponse, ClientError>;

pub struct NodeClient {
    ws: tungstenite::WebSocket<TcpStream>,
    chunks: HashMap<u32, Chunks>,
}

struct Chunks {
    total: u32,
    parts: Vec<Option<Vec<u8>>>,
    have: u32,
    bytes: usize,
}

impl NodeClient {
    pub fn connect(authority: &str) -> Result<Self, String> {
        let url = format!("ws://{authority}/v1/contract/command?encodingProtocol=native");
        let request = url
            .into_client_request()
            .map_err(|e| format!("Bad node URL: {e}"))?;
        let addrs: Vec<_> = authority
            .to_socket_addrs()
            .map_err(|e| format!("Invalid node address {authority}: {e}"))?
            .collect();
        let mut last = None;
        let mut stream = None;
        for addr in addrs {
            match TcpStream::connect_timeout(&addr, Duration::from_secs(5)) {
                Ok(s) => {
                    stream = Some(s);
                    break;
                }
                Err(e) => last = Some(e),
            }
        }
        let stream = stream.ok_or_else(|| {
            format!(
                "Could not reach Freenet at {authority}: {}",
                last.map(|e| e.to_string()).unwrap_or_else(|| "no address".into())
            )
        })?;
        let _ = stream.set_nodelay(true);
        let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
        let _ = stream.set_write_timeout(Some(WRITE_TIMEOUT));
        let (ws, _) = tungstenite::client(request, stream)
            .map_err(|e| format!("Freenet refused the WebSocket connection: {e}"))?;
        Ok(Self { ws, chunks: HashMap::new() })
    }

    fn send(&mut self, request: &ClientRequest<'_>) -> Result<(), String> {
        let bytes = bincode::serialize(request).map_err(|e| e.to_string())?;
        self.ws
            .send(Message::Binary(bytes.into()))
            .map_err(|e| format!("Freenet connection lost: {e}"))?;
        self.ws
            .flush()
            .map_err(|e| format!("Freenet connection lost: {e}"))
    }

    fn recv(&mut self) -> Result<HostResult, String> {
        loop {
            let message = self.ws.read().map_err(|e| match e {
                tungstenite::Error::Io(io) if matches!(io.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) => {
                    "Freenet stopped answering".to_string()
                }
                tungstenite::Error::ConnectionClosed | tungstenite::Error::AlreadyClosed => {
                    "Freenet disconnected".to_string()
                }
                other => format!("Freenet connection error: {other}"),
            })?;
            let bytes = match message {
                Message::Binary(b) => b.to_vec(),
                Message::Ping(p) => {
                    let _ = self.ws.send(Message::Pong(p));
                    continue;
                }
                Message::Close(_) => return Err("Freenet closed the connection".into()),
                _ => continue,
            };
            if let Some(whole) = self.take(&bytes)? {
                return Ok(whole);
            }
        }
    }

    fn take(&mut self, bytes: &[u8]) -> Result<Option<HostResult>, String> {
        let decoded: HostResult = bincode::deserialize(bytes)
            .map_err(|e| format!("Could not read Freenet's answer: {e}"))?;
        let (stream_id, index, total, data) = match &decoded {
            Ok(HostResponse::StreamHeader { .. }) => return Ok(None),
            Ok(HostResponse::StreamChunk {
                stream_id,
                index,
                total,
                data,
            }) => (*stream_id, *index, *total, data.clone()),
            _ => return Ok(Some(decoded)),
        };
        if total == 0 || total > MAX_CHUNKS || index >= total {
            return Err("Freenet sent a malformed chunk".into());
        }
        let entry = self.chunks.entry(stream_id).or_insert_with(|| Chunks {
            total,
            parts: vec![None; total as usize],
            have: 0,
            bytes: 0,
        });
        if entry.total != total {
            return Err("Freenet sent a malformed chunk".into());
        }
        if entry.parts[index as usize].is_none() {
            entry.bytes += data.len();
            entry.parts[index as usize] = Some(data.to_vec());
            entry.have += 1;
        }
        if entry.bytes > MAX_RESPONSE_BYTES {
            self.chunks.remove(&stream_id);
            return Err("Freenet response too large".into());
        }
        if entry.have < entry.total {
            return Ok(None);
        }
        let entry = self.chunks.remove(&stream_id).expect("present");
        let whole: Vec<u8> = entry.parts.into_iter().flatten().flatten().collect();
        let decoded: HostResult =
            bincode::deserialize(&whole).map_err(|e| format!("Could not read Freenet's answer: {e}"))?;
        Ok(Some(decoded))
    }

    pub fn get_doc(&mut self, key: ContractKey) -> Result<Option<Doc>, String> {
        let request = ContractRequest::Get {
            key: *key.id(),
            return_contract_code: false,
            subscribe: false,
            blocking_subscribe: false,
        };
        self.send(&ClientRequest::ContractOp(request))?;
        loop {
            match self.recv()? {
                Ok(HostResponse::ContractResponse(ContractResponse::GetResponse { key: k, state, .. })) => {
                    if k.id() != key.id() {
                        continue;
                    }
                    let doc = serde_json::from_slice(state.as_ref())
                        .map_err(|e| format!("Contract state is not a Freecord document: {e}"))?;
                    return Ok(Some(doc));
                }
                Ok(HostResponse::ContractResponse(ContractResponse::NotFound { instance_id })) => {
                    if &instance_id == key.id() {
                        return Ok(None);
                    }
                }
                Ok(HostResponse::ContractResponse(ContractResponse::UpdateNotification { .. })) => continue,
                Ok(_) => continue,
                Err(e) => {
                    let msg = e.to_string();
                    let lower = msg.to_lowercase();
                    if lower.contains("not found") || lower.contains("missing contract") {
                        return Ok(None);
                    }
                    return Err(format!("Freenet: {msg}"));
                }
            }
        }
    }

    pub fn update_doc(&mut self, key: ContractKey, delta: &serde_json::Value) -> Result<(), String> {
        let bytes = serde_json::to_vec(delta).map_err(|e| e.to_string())?;
        let request = ContractRequest::Update {
            key,
            data: UpdateData::Delta(StateDelta::from(bytes)),
        };
        self.send(&ClientRequest::ContractOp(request))?;
        loop {
            match self.recv()? {
                Ok(HostResponse::ContractResponse(ContractResponse::UpdateResponse { key: k, .. })) => {
                    if k.id() == key.id() {
                        return Ok(());
                    }
                }
                Ok(HostResponse::ContractResponse(ContractResponse::UpdateNotification { .. })) => continue,
                Ok(_) => continue,
                Err(e) => return Err(format!("Freenet rejected the update: {e}")),
            }
        }
    }
}
