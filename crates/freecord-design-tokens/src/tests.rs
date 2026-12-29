use crate::*;

#[test]
fn color_hex_roundtrip() {
    let color = Color::from_hex(0x1b1c24ff);
    assert_eq!((color.r, color.g, color.b, color.a), (0x1b, 0x1c, 0x24, 0xff));
    assert_eq!(color.hex(), 0x1b1c24ff);
    assert_eq!(color.rgb_hex(), 0x1b1c24);
    assert_eq!(Color::rgb(0xf9, 0xcb, 0x51).hex(), 0xf9cb51ff);
}

#[test]
fn themes_cover_all_modes_and_are_distinct() {
    let dark = get_theme(ThemeMode::Dark);
    assert_eq!(ThemeMode::default(), ThemeMode::Dark);
    assert_eq!(DEFAULT_THEME_NAME, "dark");
    assert_eq!(DEFAULT_THEME, dark);
    assert_ne!(get_theme(ThemeMode::Light), dark);
    assert_ne!(get_theme(ThemeMode::Ink), dark);
}

#[test]
fn scales_match_generated_values() {
    assert_eq!(spacing::_12, 12.0);
    assert_eq!(radii::DIALOG, 18.0);
    assert_eq!(borders::HAIRLINE, 1.0);
    assert_eq!(typography::font_sizes::BASE, 15.0);
    assert_eq!(typography::font_weights::SEMIBOLD, 600.0);
    assert_eq!(breakpoints::MOBILE, 760.0);
    assert_eq!(opacity::DISABLED, 0.52);
    assert_eq!(z_index::NOTICE, 30.0);
    assert_eq!(colors::avatars::PALETTE.len(), 8);
    assert_eq!(colors::WHITE.hex(), 0xffffffff);
    assert_eq!(colors::avatars::PALETTE[0].hex(), 0xb5a0fcff);
    assert!(motion::duration::FAST > 0.0);
}
