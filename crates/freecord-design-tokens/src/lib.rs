//! Freecord design tokens for native Rust clients.
//!
//! The source of truth is `packages/design-tokens/tokens/*.json` (DTCG). Regenerate this crate
//! with `pnpm --filter @freecord/design-tokens build`. `src/generated.rs` is generated; do not
//! edit it by hand.

mod generated;
mod types;

#[cfg(test)]
mod tests;

pub use generated::*;
pub use types::{Color, Theme, ThemeColors, ThemeMode};
