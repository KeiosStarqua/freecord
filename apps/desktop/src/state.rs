//! UI state and the background Freenet worker thread.

use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread;
use std::time::{Duration, Instant};

use rune::{TextEdit, Tx};

use crate::client::{Channel, FreecordClient, Message, RoomInfo, Snapshot, identity_dir};

const POLL_EVERY: Duration = Duration::from_millis(2000);

pub enum Cmd {
    SelectRoom(String),
    Send { room: String, channel: String, text: String },
    Refresh,
}

#[derive(Debug)]
pub enum WorkerMsg {
    Status(String),
    Rooms(Vec<RoomInfo>),
    Snapshot(Snapshot),
    Error(String),
    ClearError,
}

pub struct State {
    pub rooms: Vec<RoomInfo>,
    pub room: Option<String>,
    pub snapshot: Snapshot,
    pub channel: String,
    pub draft: TextEdit,
    pub status: String,
    pub connected: bool,
    pub error: Option<String>,
    cmd_tx: Option<Sender<Cmd>>,
    msg_rx: Option<Receiver<WorkerMsg>>,
    /// Commands issued when no worker is attached (unit tests and headless scenes).
    pub outbox: Vec<Cmd>,
}

impl State {
    fn empty() -> Self {
        State {
            rooms: Vec::new(),
            room: None,
            snapshot: Snapshot::default(),
            channel: "general".into(),
            draft: TextEdit::new(""),
            status: "Connecting to Freenet node…".into(),
            connected: false,
            error: None,
            cmd_tx: None,
            msg_rx: None,
            outbox: Vec::new(),
        }
    }

    pub fn live(authority: String, home: Option<PathBuf>) -> Self {
        let mut state = Self::empty();
        if rune::is_headless() {
            return Self::demo();
        }
        let (tx, rx) = mpsc::channel();
        let (msg_tx, msg_rx) = mpsc::channel();
        let id_dir = identity_dir(home);
        thread::spawn(move || worker_loop(msg_tx, rx, authority, id_dir));
        state.cmd_tx = Some(tx);
        state.msg_rx = Some(msg_rx);
        state
    }

    pub fn demo() -> Self {
        let me = "KaiOwnerKey_00000000000000000000000000000000";
        let mira = "MiraMemberKey_0000000000000000000000000000000";
        let an = "AnMemberKey_000000000000000000000000000000000";
        let room = "OrbitStudioOwnerKey_00000000000000000000000000".to_string();
        let now = 1_798_540_000_000u64;
        let mut members = std::collections::BTreeMap::new();
        members.insert(me.into(), "Kai".into());
        members.insert(mira.into(), "Mira".into());
        members.insert(an.into(), "An".into());
        let channels = vec![
            Channel {
                id: "general".into(),
                name: "general".into(),
                kind: "text".into(),
                topic: "Open conversation for everyone".into(),
                paged: false,
            },
            Channel {
                id: "showcase".into(),
                name: "showcase".into(),
                kind: "text".into(),
                topic: "Share what you are building".into(),
                paged: false,
            },
            Channel {
                id: "lounge".into(),
                name: "Lounge".into(),
                kind: "voice".into(),
                topic: "Drop in and talk".into(),
                paged: false,
            },
        ];
        let messages = vec![
            Message {
                id: format!("{mira}.m1"),
                key: mira.into(),
                channel: "general".into(),
                text: "Morning! The desktop build is rendering native Rune frames now.".into(),
                t: now + 1000,
                rev: now + 1000,
                edited: false,
            },
            Message {
                id: format!("{me}.m2"),
                key: me.into(),
                channel: "general".into(),
                text: "Nice. It talks straight to the local Freenet node over the WebSocket API, no browser in the loop.".into(),
                t: now + 2000,
                rev: now + 2000,
                edited: false,
            },
            Message {
                id: format!("{an}.m3"),
                key: an.into(),
                channel: "general".into(),
                text: "Syncs with the same communities and identity as the web client.".into(),
                t: now + 3000,
                rev: now + 3000,
                edited: false,
            },
            Message {
                id: format!("{mira}.m4"),
                key: mira.into(),
                channel: "showcase".into(),
                text: "Dropping a screenshot in showcase later today.".into(),
                t: now + 4000,
                rev: now + 4000,
                edited: false,
            },
        ];
        let mut state = Self::empty();
        state.rooms = vec![RoomInfo { owner_key: room.clone(), name: "Orbit Studio".into() }];
        state.room = Some(room.clone());
        state.snapshot = Snapshot {
            room,
            name: "Orbit Studio".into(),
            channels,
            members,
            messages,
            me: me.into(),
        };
        state.status = "Connected to Freenet".into();
        state.connected = true;
        state
    }

    pub fn poll(&mut self, _now: f64, tx: &mut Tx) -> bool {
        let mut changed = false;
        if let Some(rx) = self.msg_rx.take() {
            let mut alive = true;
            loop {
                match rx.try_recv() {
                    Ok(msg) => {
                        changed = true;
                        self.apply(msg);
                    }
                    Err(mpsc::TryRecvError::Empty) => break,
                    Err(mpsc::TryRecvError::Disconnected) => {
                        alive = false;
                        self.connected = false;
                        self.status = "Worker stopped".into();
                        changed = true;
                        break;
                    }
                }
            }
            if alive {
                self.msg_rx = Some(rx);
                tx.wake_after(Duration::from_millis(100));
            }
        }
        changed
    }

    fn apply(&mut self, msg: WorkerMsg) {
        match msg {
            WorkerMsg::Status(status) => {
                self.connected = status.starts_with("Connected");
                self.status = status;
            }
            WorkerMsg::Rooms(rooms) => {
                self.rooms = rooms;
                if let Some(room) = &self.room {
                    if !self.rooms.iter().any(|r| &r.owner_key == room) {
                        self.room = None;
                        self.snapshot = Snapshot::default();
                        self.channel = "general".into();
                    }
                }
            }
            WorkerMsg::Snapshot(snapshot) => {
                if self.room.is_none() {
                    self.room = Some(snapshot.room.clone());
                }
                if self.room.as_deref() != Some(snapshot.room.as_str()) {
                    return;
                }
                if !snapshot.channels.iter().any(|c| c.id == self.channel) {
                    self.channel = if snapshot.channels.iter().any(|c| c.id == "general") {
                        "general".into()
                    } else {
                        snapshot.channels.first().map(|c| c.id.clone()).unwrap_or_default()
                    };
                }
                self.snapshot = snapshot;
            }
            WorkerMsg::Error(err) => self.error = Some(err),
            WorkerMsg::ClearError => self.error = None,
        }
    }

    fn dispatch(&mut self, cmd: Cmd) {
        if let Some(tx) = &self.cmd_tx {
            let _ = tx.send(cmd);
        } else {
            self.outbox.push(cmd);
        }
    }

    pub fn select_room(&mut self, owner: String) {
        if self.room.as_deref() == Some(owner.as_str()) {
            return;
        }
        self.room = Some(owner.clone());
        self.snapshot = Snapshot::default();
        self.channel = "general".into();
        self.error = None;
        self.dispatch(Cmd::SelectRoom(owner));
    }

    pub fn select_channel(&mut self, id: String) {
        if self.snapshot.channels.iter().any(|c| c.id == id) {
            self.channel = id;
        }
    }

    pub fn refresh(&mut self) {
        self.error = None;
        self.dispatch(Cmd::Refresh);
    }

    pub fn dismiss_error(&mut self) {
        self.error = None;
    }

    pub fn send(&mut self) {
        let text = self.draft.text.trim().to_string();
        if text.is_empty() {
            return;
        }
        let (Some(room), true) = (self.room.clone(), self.channel_is_writable()) else {
            self.error = Some("This channel does not accept messages.".into());
            return;
        };
        self.draft.text.clear();
        self.draft.anchor = 0;
        self.draft.focus = 0;
        let channel = self.channel.clone();
        self.dispatch(Cmd::Send { room, channel, text });
    }

    pub fn channel_is_writable(&self) -> bool {
        let Some(ch) = self.snapshot.channels.iter().find(|c| c.id == self.channel) else {
            return self.snapshot.channels.is_empty();
        };
        !matches!(ch.kind.as_str(), "voice" | "stage")
    }

    pub fn current_channel(&self) -> Option<&Channel> {
        self.snapshot.channels.iter().find(|c| c.id == self.channel)
    }

    pub fn messages(&self) -> impl Iterator<Item = &Message> {
        self.snapshot.messages.iter().filter(|m| m.channel == self.channel)
    }

    pub fn display_name<'a>(&'a self, key: &'a str) -> &'a str {
        self.snapshot
            .members
            .get(key)
            .map(String::as_str)
            .unwrap_or_else(|| key.get(..8).unwrap_or(key))
    }
}

fn send_status(tx: &Sender<WorkerMsg>, last: &mut String, status: &str) {
    if last != status {
        *last = status.to_string();
        let _ = tx.send(WorkerMsg::Status(status.to_string()));
    }
}

fn conn_err(msg: &str) -> bool {
    let m = msg.to_lowercase();
    m.contains("disconnect")
        || m.contains("connection")
        || m.contains("lost")
        || m.contains("stopped answering")
        || m.contains("refused")
        || m.contains("could not reach")
}

fn push_snapshot(
    client: &mut FreecordClient,
    room: &str,
    _force: bool,
    tx: &Sender<WorkerMsg>,
    last_error: &mut String,
) -> Result<(), String> {
    match client.snapshot(room) {
        Ok(snapshot) => {
            *last_error = String::new();
            let _ = tx.send(WorkerMsg::Snapshot(snapshot));
            Ok(())
        }
        Err(e) => {
            if *last_error != e {
                *last_error = e.clone();
                let _ = tx.send(WorkerMsg::Error(e.clone()));
            }
            Err(e)
        }
    }
}

fn worker_loop(tx: Sender<WorkerMsg>, rx: Receiver<Cmd>, authority: String, id_dir: PathBuf) {
    let mut client: Option<FreecordClient> = None;
    let mut current_room: Option<String> = None;
    let mut last_status = String::new();
    let mut last_error = String::new();
    let mut last_sent_rooms: Vec<RoomInfo> = Vec::new();
    let mut last_poll = Instant::now();

    loop {
        if client.is_none() {
            send_status(&tx, &mut last_status, "Connecting to Freenet node…");
            match FreecordClient::connect(&authority, id_dir.clone()) {
                Ok(c) => {
                    let _ = tx.send(WorkerMsg::Rooms(c.rooms.clone()));
                    last_sent_rooms = c.rooms.clone();
                    if current_room
                        .as_ref()
                        .is_none_or(|r| !c.rooms.iter().any(|x| &x.owner_key == r))
                    {
                        current_room = c.rooms.first().map(|r| r.owner_key.clone());
                    }
                    send_status(&tx, &mut last_status, "Connected to Freenet");
                    client = Some(c);
                    last_poll = Instant::now() - POLL_EVERY;
                }
                Err(e) => {
                    send_status(&tx, &mut last_status, &format!("Waiting for Freenet: {e}"));
                    match rx.recv_timeout(Duration::from_millis(1000)) {
                        Ok(Cmd::Send { .. }) => {
                            let _ = tx.send(WorkerMsg::Error("Not connected to the Freenet node".into()));
                        }
                        Ok(Cmd::SelectRoom(r)) => current_room = Some(r),
                        Ok(Cmd::Refresh) => {}
                        Err(mpsc::RecvTimeoutError::Timeout) => {}
                        Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                    continue;
                }
            }
        }

        let Some(active) = client.as_mut() else { continue };
        let wait = if current_room.is_some() { POLL_EVERY } else { Duration::from_millis(800) };
        let elapsed = last_poll.elapsed();
        let remaining = wait.saturating_sub(elapsed);
        let mut drop_client = false;
        match rx.recv_timeout(remaining.min(Duration::from_millis(500))) {
            Ok(Cmd::SelectRoom(room)) => {
                current_room = Some(room.clone());
                last_error.clear();
                if let Err(e) = push_snapshot(active, &room, true, &tx, &mut last_error) {
                    if conn_err(&e) {
                        drop_client = true;
                    }
                }
                last_poll = Instant::now();
            }
            Ok(Cmd::Send { room, channel, text }) => {
                match active.send(&room, &channel, &text) {
                    Ok(()) => {
                        let _ = tx.send(WorkerMsg::ClearError);
                        last_error.clear();
                        if let Err(e) = push_snapshot(active, &room, true, &tx, &mut last_error) {
                            if conn_err(&e) {
                                drop_client = true;
                            }
                        }
                    }
                    Err(e) => {
                        let _ = tx.send(WorkerMsg::Error(e.clone()));
                        if conn_err(&e) {
                            drop_client = true;
                        }
                    }
                }
                last_poll = Instant::now();
            }
            Ok(Cmd::Refresh) => {
                active.reload_identity();
                let rooms = active.rooms.clone();
                if rooms != last_sent_rooms {
                    last_sent_rooms = rooms.clone();
                    let _ = tx.send(WorkerMsg::Rooms(rooms.clone()));
                }
                if current_room.as_ref().is_none_or(|r| !rooms.iter().any(|x| &x.owner_key == r)) {
                    current_room = rooms.first().map(|r| r.owner_key.clone());
                }
                if let Some(room) = current_room.clone() {
                    last_error.clear();
                    if let Err(e) = push_snapshot(active, &room, true, &tx, &mut last_error) {
                        if conn_err(&e) {
                            drop_client = true;
                        }
                    }
                }
                last_poll = Instant::now();
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if last_poll.elapsed() >= POLL_EVERY {
                    last_poll = Instant::now();
                    if let Some(room) = current_room.clone() {
                        if let Err(e) = push_snapshot(active, &room, false, &tx, &mut last_error) {
                            if conn_err(&e) {
                                drop_client = true;
                            }
                        }
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        if drop_client {
            client = None;
            last_poll = Instant::now();
        }
    }
}


