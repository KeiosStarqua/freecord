//! Original v0.2 kinds. Behaviour must stay identical to the pre-registry code.
use super::Spec;

pub const SPECS: &[Spec] = &[
    Spec { name: "guild", rows: 1, global: true, owner_only: true, ops: &["space"], fixed_id: Some("space"), ..Spec::BASE },
    Spec { name: "listing", rows: 1, global: true, owner_only: true, ops: &["listing"], fixed_id: Some("listing"), ..Spec::BASE },
    Spec { name: "audit", rows: 512, global: true, owner_only: true, ops: &["audit"], ..Spec::BASE },
    Spec { name: "reports", rows: 512, global: true, ops: &["report"], data_max: 8192, ..Spec::BASE },
    Spec { name: "moderation", rows: 512, global: true, ops: &["hide"], data_max: 2048, ..Spec::BASE },
    Spec { name: "members", rows: 256, global: true, ops: &["profile"], fixed_id: Some("profile"), ..Spec::BASE },
    Spec { name: "presence", rows: 256, global: true, ops: &["presence"], fixed_id: Some("presence"), ..Spec::BASE },
    Spec { name: "requests", rows: 256, global: true, open_auth: true, ops: &["apply"], fixed_id: Some("apply"), data_max: 4096, ..Spec::BASE },
    Spec { name: "admissions", rows: 256, global: true, owner_only: true, ops: &["decision"], data_max: 4096, ..Spec::BASE },
    Spec { name: "chat", rows: 2048, ops: &["post", "reaction", "delete"], ..Spec::BASE },
    Spec { name: "files", rows: 80, ops: &["part"], ..Spec::BASE },
    Spec { name: "events", rows: 512, ops: &["event", "poll", "delete"], ..Spec::BASE },
    Spec { name: "votes", rows: 2048, ops: &["vote"], data_max: 2048, ..Spec::BASE },
    Spec { name: "calls", rows: 256, ops: &["call"], fixed_id: Some("call"), ..Spec::BASE },
    Spec { name: "signals", rows: 96, global: true, ops: &["rtc"], data_max: 39999, ..Spec::BASE },
    Spec { name: "dm", rows: 2048, global: true, ops: &["dm", "purge", "invite"], ..Spec::BASE },
    Spec { name: "social", rows: 512, global: true, ops: &["friend"], ..Spec::BASE },
    Spec { name: "activity", rows: 512, ops: &["move", "score"], ..Spec::BASE },
];
