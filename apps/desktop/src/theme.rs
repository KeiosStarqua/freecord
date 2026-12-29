//! Freecord dark palette and text styles, taken from `packages/design-tokens` and
//! `apps/web/src/ui.css` so the desktop window matches the web UI.

use freecord_design_tokens::colors::avatars::PALETTE;
use freecord_design_tokens::{DEFAULT_THEME, colors};
use rune::{Color, TextStyle};

pub const BG: u32 = DEFAULT_THEME.bg.rgb_hex();
pub const SIDE: u32 = DEFAULT_THEME.side.rgb_hex();
pub const RAIL: u32 = DEFAULT_THEME.rail.rgb_hex();
pub const TEXT: u32 = DEFAULT_THEME.text.rgb_hex();
pub const SUB: u32 = DEFAULT_THEME.sub.rgb_hex();
pub const BODY: u32 = DEFAULT_THEME.body.rgb_hex();
pub const BORDER: u32 = DEFAULT_THEME.border.rgb_hex();
pub const SURFACE: u32 = DEFAULT_THEME.surface.rgb_hex();
pub const FIELD: u32 = DEFAULT_THEME.field.rgb_hex();
pub const ACCENT: u32 = DEFAULT_THEME.accent.rgb_hex();
pub const PURPLE: u32 = DEFAULT_THEME.purple.rgb_hex();
pub const TINT: u32 = DEFAULT_THEME.tint.rgb_hex();
pub const RED: u32 = DEFAULT_THEME.red.rgb_hex();
pub const GREEN: u32 = DEFAULT_THEME.green.rgb_hex();
pub const WHITE: u32 = colors::WHITE.rgb_hex();

/// sRGB hex to Rune's linear working colour.
pub fn c(hex: u32) -> Color {
    let ch = |shift: u32| rune::color::srgb_decode(((hex >> shift) & 0xff) as f32 / 255.0);
    Color {
        r: ch(16),
        g: ch(8),
        b: ch(0),
        a: 1.0,
    }
}

pub fn ui(size: f32, weight: f32) -> TextStyle {
    TextStyle::new(size, weight)
}

pub fn avatar_colour(key: &str) -> Color {
    let mut h: u32 = 0;
    for b in key.bytes() {
        h = h.wrapping_mul(31).wrapping_add(b as u32);
    }
    c(PALETTE[(h as usize) % PALETTE.len()].rgb_hex())
}
