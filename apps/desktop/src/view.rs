//! The Rune view: room rail, channel sidebar, message list and composer.

use rune::{Cx, El, ScrollSpec, col, el, row, text, text_input};

use crate::client::{Channel, Message};
use crate::state::State;
use crate::theme::{self, BODY, BORDER, FIELD, GREEN, PURPLE, RAIL, RED, SIDE, SUB, SURFACE, TEXT, TINT};

fn colour(hex: u32) -> rune::Color {
    theme::c(hex)
}

fn initial(name: &str) -> String {
    name.chars()
        .next()
        .map(|c| c.to_uppercase().to_string())
        .unwrap_or_else(|| "?".into())
}

fn time_label(t: u64) -> String {
    use chrono::TimeZone;
    let secs = (t / 1000) as i64;
    chrono::Local
        .timestamp_opt(secs, 0)
        .single()
        .map(|d| d.format("%H:%M").to_string())
        .unwrap_or_default()
}

pub fn view(s: &State, _cx: &mut Cx<State>) -> El {
    if s.rooms.is_empty() {
        col().key("app").w_full().h_full().fill(colour(theme::BG)).child(welcome(s))
    } else {
        row().key("app").w_full().h_full().min_h(0.0).fill(colour(theme::BG))
            .child(rail(s))
            .child(side(s))
            .child(main(s))
    }
}

fn welcome(s: &State) -> El {
    let card = col()
        .w(520.0)
        .padding(28.0)
        .gap(12.0)
        .radius(18.0)
        .fill(colour(SIDE))
        .border(1.0, colour(BORDER))
        .items_center()
        .child(
            el()
                .size(56.0, 56.0)
                .radius(18.0)
                .fill(colour(PURPLE))
                .center()
                .child(text("F").font(theme::ui(26.0, 800.0)).color(colour(theme::WHITE))),
        )
        .child(text("Freecord").font(theme::ui(28.0, 750.0)).color(colour(TEXT)))
        .child(
            text("Native desktop client on Rune")
                .font(theme::ui(13.0, 500.0))
                .color(colour(SUB)),
        )
        .child(
            text(if s.room.is_none() && s.rooms.is_empty() && s.status.starts_with("Waiting") {
                "Freenet node is not reachable yet."
            } else {
                "No communities are stored in this profile yet."
            })
            .w(464.0)
            .font(theme::ui(13.0, 500.0))
            .color(colour(BODY))
            .wrap(),
        )
        .child(
            text("Create or join a community from the web UI or CLI, then press Refresh. The desktop app reads the same identity file (~/.freecord/v2/identity-v2.json, or FREECORD_HOME).")
                .w(464.0)
                .font(theme::ui(12.0, 400.0))
                .color(colour(SUB))
                .wrap(),
        )
        .child(
            row()
                .gap(8.0)
                .items_center()
                .child(
                    el()
                        .size(8.0, 8.0)
                        .radius(4.0)
                        .fill(colour(if s.connected { GREEN } else { SUB }))
                        .a11y_hidden(),
                )
                .child(text(s.status.clone()).font(theme::ui(12.0, 500.0)).color(colour(SUB))),
        )
        .child(
            el()
                .key("refresh")
                .role("button")
                .focusable(true)
                .label("Refresh profile")
                .h(40.0)
                .px(18.0)
                .center()
                .radius(12.0)
                .fill(colour(PURPLE))
                .on_press(|s: &mut State| s.refresh())
                .child(text("Refresh profile").font(theme::ui(13.0, 650.0)).color(colour(theme::WHITE))),
        );
    col().w_full().h_full().center().child(card)
}

fn rail(s: &State) -> El {
    let mut rail = col()
        .key("rail")
        .w(64.0)
        .h_full()
        .fill(colour(RAIL))
        .items_center()
        .py(12.0)
        .gap(8.0)
        .child(
            el()
                .size(38.0, 38.0)
                .radius(12.0)
                .fill(colour(PURPLE))
                .center()
                .child(text("F").font(theme::ui(18.0, 800.0)).color(colour(theme::WHITE))),
        );
    for room in &s.rooms {
        let selected = s.room.as_deref() == Some(room.owner_key.as_str());
        let owner = room.owner_key.clone();
        let label = format!("Open {}", room.name);
        rail = rail.child(
            el()
                .key(format!("room-{}", room.owner_key))
                .role("button")
                .focusable(true)
                .label(label)
                .size(40.0, 40.0)
                .radius(14.0)
                .fill(colour(if selected { TINT } else { SURFACE }))
                .border(if selected { 1.0 } else { 0.0 }, colour(theme::ACCENT))
                .center()
                .on_press(move |s: &mut State| s.select_room(owner.clone()))
                .child(
                    text(initial(&room.name))
                        .font(theme::ui(15.0, 700.0))
                        .color(colour(if selected { TEXT } else { SUB })),
                ),
        );
    }
    rail
}

fn side(s: &State) -> El {
    let room_name = if !s.snapshot.name.is_empty() {
        s.snapshot.name.clone()
    } else {
        s.rooms
            .iter()
            .find(|r| s.room.as_deref() == Some(r.owner_key.as_str()))
            .map(|r| r.name.clone())
            .unwrap_or_else(|| "Freecord".into())
    };

    let header = col()
        .w_full()
        .px(16.0)
        .pt(16.0)
        .pb(12.0)
        .gap(4.0)
        .child(
            row()
                .w_full()
                .items_center()
                .gap(8.0)
                .child(text(room_name).font(theme::ui(16.0, 700.0)).color(colour(TEXT)).grow(1.0).truncate()),
        )
        .child(
            row()
                .w_full()
                .center_y()
                .gap(6.0)
                .child(
                    el()
                        .size(8.0, 8.0)
                        .radius(4.0)
                        .fill(colour(if s.connected { GREEN } else { SUB }))
                        .a11y_hidden(),
                )
                .child(text(s.status.clone()).font(theme::ui(11.5, 500.0)).color(colour(SUB)).truncate()),
        );

    let mut channels = col()
        .key("channels")
        .w_full()
        .grow(1.0)
        .shrink()
        .min_h(0.0)
        .scroll(ScrollSpec::default())
        .px(8.0)
        .py(8.0)
        .gap(2.0);
    for ch in &s.snapshot.channels {
        channels = channels.child(channel_row(ch, s.channel == ch.id));
    }

    let self_key = s.snapshot.me.clone();
    let name = if self_key.is_empty() {
        "Not signed in".to_string()
    } else {
        s.display_name(&self_key).to_string()
    };
    let footer = row()
        .w_full()
        .px(12.0)
        .py(10.0)
        .gap(10.0)
        .items_center()
        .border(1.0, colour(BORDER))
        .child(
            el()
                .size(32.0, 32.0)
                .radius(16.0)
                .fill(theme::avatar_colour(&self_key))
                .center()
                .child(text(initial(&name)).font(theme::ui(13.0, 700.0)).color(colour(theme::BG))),
        )
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(1.0)
                .child(text(name).font(theme::ui(13.0, 650.0)).color(colour(TEXT)).truncate())
                .child(text("Online").font(theme::ui(11.0, 400.0)).color(colour(SUB))),
        );

    col()
        .key("side")
        .w(244.0)
        .h_full()
        .min_h(0.0)
        .fill(colour(SIDE))
        .border(1.0, colour(BORDER))
        .child(header)
        .child(el().w_full().h(1.0).fill(colour(BORDER)))
        .child(channels)
        .child(footer)
}

fn channel_row(ch: &Channel, selected: bool) -> El {
    let id = ch.id.clone();
    let prefix = match ch.kind.as_str() {
        "voice" | "stage" => "•",
        _ => "#",
    };
    let label = format!("Open channel {}", ch.name);
    row()
        .key(format!("channel-{}", ch.id))
        .role("button")
        .focusable(true)
        .label(label)
        .w_full()
        .h(34.0)
        .px(10.0)
        .gap(8.0)
        .center_y()
        .radius(8.0)
        .fill(colour(if selected { SURFACE } else { SIDE }))
        .on_press(move |s: &mut State| s.select_channel(id.clone()))
        .child(text(prefix).font(theme::ui(13.0, 600.0)).color(colour(SUB)))
        .child(
            text(ch.name.clone())
                .font(theme::ui(13.5, if selected { 650.0 } else { 450.0 }))
                .color(colour(if selected { TEXT } else { SUB }))
                .grow(1.0)
                .truncate(),
        )
}

fn main(s: &State) -> El {
    let ch = s.current_channel();
    let ch_name = ch.map(|c| c.name.clone()).unwrap_or_else(|| s.channel.clone());
    let ch_topic = ch.map(|c| c.topic.clone()).unwrap_or_default();

    let header = row()
        .w_full()
        .h(56.0)
        .px(20.0)
        .gap(12.0)
        .items_center()
        .fill(colour(theme::BG))
        .border(1.0, colour(BORDER))
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(1.0)
                .child(text(format!("# {ch_name}")).font(theme::ui(15.0, 700.0)).color(colour(TEXT)).truncate())
                .child(text(ch_topic).font(theme::ui(12.0, 400.0)).color(colour(SUB)).truncate()),
        );

    let mut column = col()
        .key("main")
        .grow(1.0)
        .shrink()
        .min_w(0.0)
        .min_h(0.0)
        .h_full()
        .fill(colour(theme::BG))
        .child(header);

    if let Some(err) = &s.error {
        column = column.child(
            row()
                .w_full()
                .px(20.0)
                .py(9.0)
                .gap(10.0)
                .items_center()
                .fill(colour(theme::SURFACE))
                .child(text(err.clone()).font(theme::ui(12.5, 500.0)).color(colour(RED)).grow(1.0).wrap())
                .child(
                    el()
                        .key("dismiss-error")
                        .role("button")
                        .focusable(true)
                        .label("Dismiss error")
                        .px(10.0)
                        .h(26.0)
                        .center()
                        .radius(8.0)
                        .fill(colour(SURFACE))
                        .on_press(|s: &mut State| s.dismiss_error())
                        .child(text("Dismiss").font(theme::ui(11.5, 600.0)).color(colour(TEXT))),
                ),
        );
    }

    if s.snapshot.channels.is_empty() {
        column = column.child(
            col()
                .key("messages")
                .w_full()
                .grow(1.0)
                .shrink()
                .min_h(0.0)
                .center()
                .fill(colour(theme::BG))
                .child(
                    text(if s.room.is_some() {
                        "Loading messages from the Freenet node…"
                    } else {
                        "Select a community"
                    })
                    .font(theme::ui(13.5, 500.0))
                    .color(colour(SUB)),
                ),
        );
    } else {
        let mut list = col()
            .key("messages")
            .w_full()
            .grow(1.0)
            .shrink()
            .min_h(0.0)
            .scroll(ScrollSpec::stick_bottom())
            .px(20.0)
            .py(12.0)
            .gap(10.0)
            .fill(colour(theme::BG));
        let mut count = 0usize;
        for m in s.messages() {
            count += 1;
            list = list.child(message_row(s, m));
        }
        if count == 0 {
            list = list.child(
                col()
                    .w_full()
                    .py(24.0)
                    .center()
                    .child(
                        text(format!("No messages in #{ch_name} yet. Say hello."))
                            .font(theme::ui(13.0, 450.0))
                            .color(colour(SUB)),
                    ),
            );
        }
        column = column.child(list);
    }

    let writable = s.channel_is_writable();
    if writable && !s.snapshot.channels.is_empty() {
        let has_text = !s.draft.text.trim().is_empty();
        column = column.child(
            row()
                .w_full()
                .px(20.0)
                .py(12.0)
                .gap(8.0)
                .items_center()
                .fill(colour(theme::BG))
                .border(1.0, colour(BORDER))
                .child(
                    text_input(&s.draft, theme::ui(14.0, 450.0))
                        .key("composer")
                        .label("Message")
                        .placeholder(format!("Message #{ch_name}"), colour(SUB))
                        .single_line()
                        .grow(1.0)
                        .min_w(0.0)
                        .h(42.0)
                        .px(12.0)
                        .radius(12.0)
                        .fill(colour(FIELD))
                        .color(colour(TEXT))
                        .on_edit(|s: &mut State| &mut s.draft)
                        .on_submit(|s: &mut State, _: &mut rune::Tx| s.send()),
                )
                .child(
                    el()
                        .key("send")
                        .role("button")
                        .focusable(true)
                        .label("Send message")
                        .h(42.0)
                        .px(16.0)
                        .center()
                        .radius(12.0)
                        .fill(colour(if has_text { PURPLE } else { SURFACE }))
                        .on_press(|s: &mut State| s.send())
                        .child(
                            text("Send")
                                .font(theme::ui(13.5, 650.0))
                                .color(colour(if has_text { 0xffffff } else { SUB })),
                        ),
                ),
        );
    } else if !s.snapshot.channels.is_empty() && !writable {
        column = column.child(
            row()
                .w_full()
                .px(20.0)
                .py(14.0)
                .items_center()
                .border(1.0, colour(BORDER))
                .child(
                    text("Voice channels are not available in this desktop preview.")
                        .font(theme::ui(12.5, 450.0))
                        .color(colour(SUB)),
                ),
        );
    }

    column
}

fn message_row(s: &State, m: &Message) -> El {
    let name = s.display_name(&m.key);
    let own = m.key == s.snapshot.me;
    let stamp = time_label(m.t);
    let mut meta = row().gap(8.0).items_center();
    meta = meta
        .child(
            text(name.to_string())
                .font(theme::ui(13.0, 700.0))
                .color(colour(if own { theme::ACCENT } else { TEXT })),
        )
        .child(text(stamp).font(theme::ui(11.0, 400.0)).color(colour(SUB)));
    if m.edited {
        meta = meta.child(text("(edited)").font(theme::ui(11.0, 400.0)).color(colour(SUB)));
    }
    row()
        .key(format!("msg-{}", m.id))
        .w_full()
        .gap(10.0)
        .items_center()
        .child(
            el()
                .size(36.0, 36.0)
                .radius(18.0)
                .fill(theme::avatar_colour(&m.key))
                .center()
                .child(text(initial(name)).font(theme::ui(14.0, 700.0)).color(colour(theme::BG))),
        )
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(2.0)
                .child(meta)
                .child(text(m.text.clone()).font(theme::ui(14.0, 400.0)).color(colour(BODY)).wrap()),
        )
}
