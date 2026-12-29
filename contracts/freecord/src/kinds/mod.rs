//! Kind registry. Every contract instance is parameterised by `(protocol,
//! owner, kind, channel)`; the kind selects a `Spec` that drives generic
//! validation in `Entry::check`. Each domain file owns one `SPECS` table and
//! its per-kind `hook` validators. Add kinds by editing only your own file.
use super::{Entry, ResultOf, Scope};

mod apps;
mod content;
mod core;
mod ext;
mod governance;
mod identity;
mod journal;

/// Extra per-kind validation of an already structurally valid entry. Hooks
/// treat `Entry::data` as untrusted and must fail closed.
pub type Hook = fn(&Entry, &Scope) -> ResultOf<()>;

pub struct Spec {
    /// Kind name used in scope position 2.
    pub name: &'static str,
    /// Max rows (entries) per contract instance. Must be > 0.
    pub rows: usize,
    /// Global kinds use channel `main`; channel kinds use a channel id.
    pub global: bool,
    /// Only the scope owner key may write.
    pub owner_only: bool,
    /// Non-owners need no membership certificate (`auth` must be empty);
    /// the entry signature and policy write/deny lists still apply.
    pub open_auth: bool,
    /// Allowed `op` values.
    pub ops: &'static [&'static str],
    /// Required entry id, when the kind is a singleton per author.
    pub fixed_id: Option<&'static str>,
    /// Max `data` bytes (hard cap 100000).
    pub data_max: usize,
    pub hook: Option<Hook>,
    /// Evict the oldest rows by (t, sig) instead of rejecting over-cap merges.
    pub evict: bool,
}
impl Spec {
    pub const BASE: Spec = Spec {
        name: "",
        rows: 0,
        global: false,
        owner_only: false,
        open_auth: false,
        ops: &[],
        fixed_id: None,
        data_max: 100000,
        hook: None,
        evict: false,
    };
}

const TABLES: &[&[Spec]] = &[
    core::SPECS,
    identity::SPECS,
    governance::SPECS,
    content::SPECS,
    apps::SPECS,
    ext::SPECS,
    journal::SPECS,
];

pub fn find(kind: &str) -> Option<&'static Spec> {
    TABLES.iter().flat_map(|t| t.iter()).find(|s| s.name == kind)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn registry_is_well_formed() {
        let mut seen = std::collections::BTreeSet::new();
        for s in TABLES.iter().flat_map(|t| t.iter()) {
            assert!(seen.insert(s.name), "duplicate kind {}", s.name);
            assert!(s.rows > 0 && !s.name.is_empty() && !s.ops.is_empty(), "{}", s.name);
            assert!(s.data_max <= 100000, "{}", s.name);
            assert!(s.name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'), "{}", s.name);
            assert!(!(s.owner_only && s.open_auth), "{}", s.name);
        }
    }
}
