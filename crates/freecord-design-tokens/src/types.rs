//! Hand-written types shared by the generated design tokens.

/// sRGB color with straight 8-bit channels.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Color {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: u8,
}

impl Color {
    /// Builds a color from `0xRRGGBBAA`.
    pub const fn from_hex(hex: u32) -> Self {
        Self {
            r: (hex >> 24) as u8,
            g: (hex >> 16) as u8,
            b: (hex >> 8) as u8,
            a: hex as u8,
        }
    }

    /// Returns `0xRRGGBBAA`.
    pub const fn hex(self) -> u32 {
        ((self.r as u32) << 24)
            | ((self.g as u32) << 16)
            | ((self.b as u32) << 8)
            | self.a as u32
    }

    /// Returns `0xRRGGBB`, useful for frameworks that store opaque colors as `u32`.
    pub const fn rgb_hex(self) -> u32 {
        ((self.r as u32) << 16) | ((self.g as u32) << 8) | self.b as u32
    }

    /// Builds an opaque color from 8-bit RGB channels.
    pub const fn rgb(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b, a: 255 }
    }
}

/// One of the Freecord color themes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum ThemeMode {
    #[default]
    Dark,
    Light,
    Ink,
}

/// Semantic color palette for one theme.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct ThemeColors {
    pub bg: Color,
    pub side: Color,
    pub rail: Color,
    pub text: Color,
    pub sub: Color,
    pub body: Color,
    pub border: Color,
    pub surface: Color,
    pub field: Color,
    pub accent: Color,
    pub purple: Color,
    pub tint: Color,
    pub red: Color,
    pub green: Color,
}

pub type Theme = ThemeColors;
