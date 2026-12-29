//! Freecord native desktop client on Rune.
//!
//! It talks to the local Freenet node directly over its WebSocket API (the same
//! native protocol River's desktop app uses) and reads the Freecord identity from
//! `~/.freecord/v2/identity-v2.json` (`FREECORD_HOME` overrides).
//!
//! Run:      `cargo run -- --node 127.0.0.1:7509`
//! Snapshot: `cargo run -- --snap out.png --scene chat`
//! Welcome:  `cargo run -- --snap out.png --scene welcome`

#![forbid(unsafe_code)]
#![allow(clippy::collapsible_if, clippy::collapsible_match, clippy::too_many_arguments, clippy::type_complexity)]

mod client;
mod crypto;
mod node;
mod state;
mod theme;
mod view;

use std::path::PathBuf;

use std::sync::OnceLock;

use rune::AppSpec;

use crate::client::Snapshot;
use crate::state::State;

fn scene_chat(s: &mut State) {
    *s = State::demo();
}

fn scene_welcome(s: &mut State) {
    let mut w = State::demo();
    w.rooms.clear();
    w.room = None;
    w.snapshot = Snapshot::default();
    w.connected = false;
    w.status = "Waiting for Freenet: connect a local node on 127.0.0.1:7509".into();
    *s = w;
}

const SCENES: &[(&str, fn(&mut State))] = &[("chat", scene_chat), ("welcome", scene_welcome)];

#[derive(Clone)]
struct Options {
    authority: String,
    home: Option<PathBuf>,
}

fn parse_args() -> Options {
    let mut opts = Options {
        authority: std::env::var("FREENET_NODE")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| node::DEFAULT_AUTHORITY.to_string()),
        home: None,
    };
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--node" => {
                if let Some(v) = args.next() {
                    opts.authority = v;
                }
            }
            "--home" => opts.home = args.next().map(PathBuf::from),
            _ => {}
        }
    }
    opts
}

fn wants_help(args: impl Iterator<Item = std::ffi::OsString>) -> bool {
    args.into_iter().any(|a| a == "--help" || a == "-h")
}

static OPTIONS: OnceLock<Options> = OnceLock::new();

fn init_state() -> State {
    let opts = OPTIONS.get();
    match opts {
        Some(o) => State::live(o.authority.clone(), o.home.clone()),
        None => State::live(node::DEFAULT_AUTHORITY.to_string(), None),
    }
}

fn spec() -> AppSpec<State> {
    AppSpec::<State> {
        min_size: Some((900.0, 560.0)),
        scenes: SCENES,
        poll: Some(State::poll),
        ..AppSpec::new("Freecord", (1180.0, 760.0), init_state, view::view)
    }
}

fn main() {
    if matches!(std::env::args().nth(1).as_deref(), Some("--version" | "-V")) {
        use std::io::Write;
        let _ = writeln!(std::io::stdout(), "freecord-desktop {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    if wants_help(std::env::args_os().skip(1)) {
        use std::io::Write;
        let _ = write!(
            std::io::stdout(),
            "Freecord desktop ({})\n\n\
             Usage: freecord-desktop [OPTIONS]\n\n\
             Options:\n  \
               -h, --help           Print this help message and exit\n  \
               -V, --version        Print version information and exit\n  \
               --node <host:port>   Freenet node client API (or set FREENET_NODE)\n  \
               --home <dir>         Freecord profile dir (or set FREECORD_HOME)\n\n\
             Headless (Rune): --snap FILE [--scene chat|welcome], --tree FILE, --script FILE\n",
            env!("CARGO_PKG_VERSION")
        );
        return;
    }
    let opts = parse_args();
    let _ = OPTIONS.set(opts);
    rune::run(spec());
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::Cmd;
    use rune::{Env, Runtime};
    use crate::theme;

    fn runtime() -> Runtime<State> {
        let mut rt = Runtime::new(
            State::demo(),
            view::view,
            (1180.0, 760.0),
            Env {
                system_dark: true,
                scale: 2.0,
            },
        );
        rt.frame(0.0);
        rt
    }

    #[test]
    fn chat_scene_renders_rail_sidebar_and_messages() {
        let rt = runtime();
        assert!(rt.find("composer").is_some(), "composer is laid out");
        assert!(rt.find("send").is_some(), "send button is laid out");
        assert!(rt.find("channel-general").is_some());
        assert!(rt.find("channel-showcase").is_some());
        assert_eq!(rt.state.channel, "general");
        assert_eq!(rt.state.messages().count(), 3);
    }

    #[test]
    fn clicking_a_channel_filters_messages() {
        let mut rt = runtime();
        let (x, y) = rt.find("channel-showcase").expect("channel row");
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(1.0 / 60.0);
        assert_eq!(rt.state.channel, "showcase");
        assert_eq!(rt.state.messages().count(), 1);
        assert!(rt.state.messages().next().unwrap().text.contains("screenshot"));
    }

    #[test]
    fn send_button_queues_the_trimmed_message_and_clears_the_draft() {
        let mut rt = runtime();
        rt.update(|s, _| s.draft.text = "  hello Freenet  ".into());
        rt.frame(1.0 / 60.0);
        let (x, y) = rt.find("send").expect("send button");
        rt.pointer_down(x, y);
        rt.pointer_up(x, y);
        rt.frame(1.0 / 60.0);
        assert!(rt.state.draft.text.is_empty());
        assert!(matches!(
            rt.state.outbox.as_slice(),
            [Cmd::Send { room, channel, text }]
                if room == &rt.state.room.clone().unwrap()
                    && channel == "general"
                    && text == "hello Freenet"
        ));
    }

    #[test]
    fn voice_channel_is_not_writable() {
        let mut rt = runtime();
        rt.state.select_channel("lounge".into());
        rt.state.draft.text = "should not send".into();
        rt.state.send();
        assert!(rt.state.outbox.is_empty());
        assert!(rt.state.error.is_some());
    }

    #[test]
    fn palette_matches_the_web_dark_theme() {
        assert_eq!(theme::BG, 0x1b1c24);
        assert_eq!(theme::PURPLE, 0x8b6df5);
        assert_eq!(theme::avatar_colour("abc"), theme::avatar_colour("abc"));
    }
}
