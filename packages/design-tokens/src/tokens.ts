// Freecord design system, extracted from apps/web/src/ui.css and the static UI tokens in
// apps/web/src/view.ts, apps/web/index.html and apps/web/public/install.webmanifest.
// Keep this file as the source of truth; run `pnpm --filter @freecord/design-tokens build`.

export const themeNames = ['dark', 'light', 'ink'] as const;
export type ThemeName = (typeof themeNames)[number];
export const defaultTheme: ThemeName = 'dark';

export interface ThemeColors {
  bg: string;
  side: string;
  rail: string;
  text: string;
  sub: string;
  body: string;
  border: string;
  surface: string;
  field: string;
  accent: string;
  purple: string;
  tint: string;
  red: string;
  green: string;
}

export const themeColors = {
  dark: {
    bg: '#1b1c24',
    side: '#15161d',
    rail: '#111218',
    text: '#f0f0f6',
    sub: '#a4a6b8',
    body: '#ddddea',
    border: '#2c2d38',
    surface: '#242531',
    field: '#292b38',
    accent: '#b59aff',
    purple: '#8b6df5',
    tint: '#372f55',
    red: '#fb777f',
    green: '#68d7ad',
  },
  light: {
    bg: '#fcfbff',
    side: '#f1f2fa',
    rail: '#e9e8f5',
    text: '#1a1a2b',
    sub: '#60677a',
    body: '#333543',
    border: '#dfdeea',
    surface: '#e8e8f6',
    field: '#e7e8f5',
    accent: '#6847cc',
    purple: '#7550de',
    tint: '#e2dafa',
    red: '#fb777f',
    green: '#047857',
  },
  ink: {
    bg: '#090909',
    side: '#111',
    rail: '#030303',
    text: '#f0f0f6',
    sub: '#a4a6b8',
    body: '#ddddea',
    border: '#242424',
    surface: '#151515',
    field: '#181818',
    accent: '#b59aff',
    purple: '#8b6df5',
    tint: '#372f55',
    red: '#fb777f',
    green: '#68d7ad',
  },
} as const satisfies Record<ThemeName, ThemeColors>;

export const themeOverrides = {
  light: {
    bg: '#fcfbff',
    side: '#f1f2fa',
    rail: '#e9e8f5',
    text: '#1a1a2b',
    sub: '#60677a',
    body: '#333543',
    border: '#dfdeea',
    surface: '#e8e8f6',
    field: '#e7e8f5',
    accent: '#6847cc',
    tint: '#e2dafa',
    purple: '#7550de',
    green: '#047857',
  },
  ink: {
    bg: '#090909',
    side: '#111',
    rail: '#030303',
    field: '#181818',
    surface: '#151515',
    border: '#242424',
  },
} as const satisfies Record<Exclude<ThemeName, 'dark'>, Partial<ThemeColors>>;

export const themeColorSchemes = {
  dark: 'dark',
  light: 'light',
  ink: 'dark',
} as const satisfies Record<ThemeName, 'dark' | 'light'>;

export const colors = {
  white: '#fff',
  black: '#000',
  avatars: {
    palette: [
      '#b5a0fc',
      '#ffa6bd',
      '#6edccc',
      '#ffbb74',
      '#91b5ff',
      '#de9ff6',
      '#f69383',
      '#95cf8c',
    ],
    background: '#292338',
    defaultRole: '#ab91ff',
  },
  highlight: {
    crown: '#efc76b',
    pinnedBackground: '#f9cb5110',
    pinnedBorder: '#d8b96c',
  },
  state: {
    dangerStrong: '#99374d',
  },
  server: {
    hueCycle: [265, 160, 24, 212, 339],
    text: 'hsl(var(--h) 82% 77%)',
    surfaceStart: 'hsl(var(--h) 35% 25%)',
    surfaceEnd: 'hsl(var(--h) 28% 17%)',
    chosenGradient: ['#b79bff', '#7b60fa'],
  },
  overlays: {
    heroShade: '#161331f5',
    heroShadeHover: '#161331de',
    stageCaption: '#14131ba8',
    dialogBackdrop: '#060714a8',
    scrim: '#0006',
    scrimStrong: '#0008',
  },
  brand: {
    logoGradient: ['#c7b5ff', '#8c6fff'],
  },
  discover: {
    heroFrom: '#2f49cf',
    heroVia: '#3a349f',
    heroTo: '#1b1a3b',
  },
  app: {
    manifestBackground: '#17171f',
    manifestTheme: '#17171f',
    metaThemeColor: '#14141c',
  },
} as const;

export const typography = {
  fontFamily: {
    sans: "Inter, 'Segoe UI', system-ui, sans-serif",
    mono: 'ui-monospace, monospace',
  },
  fontSizes: {
    xs: '11px',
    sm: '12px',
    md: '13px',
    lg: '14px',
    base: '15px',
    xl: '16px',
    '2xl': '18px',
    '3xl': '20px',
    display: '32px',
    emoji: '23px',
  },
  fontWeights: {
    regular: 400,
    medium: 500,
    emphasis: 550,
    semibold: 600,
    bold: 650,
    heavy: 700,
  },
  lineHeights: {
    base: 1.5,
    content: 1.55,
    code: 1.55,
    display: 1.05,
  },
  letterSpacing: {
    tight: '-0.35px',
    brand: '-0.75px',
    caps: '1px',
  },
} as const;

export const spacing = {
  0: '0px',
  1: '1px',
  2: '2px',
  3: '3px',
  4: '4px',
  5: '5px',
  6: '6px',
  7: '7px',
  8: '8px',
  9: '9px',
  10: '10px',
  11: '11px',
  12: '12px',
  13: '13px',
  14: '14px',
  15: '15px',
  16: '16px',
  17: '17px',
  18: '18px',
  20: '20px',
  21: '21px',
  24: '24px',
  25: '25px',
  26: '26px',
  28: '28px',
  30: '30px',
  32: '32px',
  36: '36px',
  40: '40px',
  44: '44px',
  55: '55px',
} as const;

export const radii = {
  xs: '4px',
  sm: '5px',
  md: '6px',
  lg: '7px',
  xl: '8px',
  '2xl': '9px',
  '3xl': '10px',
  '4xl': '11px',
  '5xl': '12px',
  '6xl': '13px',
  '7xl': '14px',
  '8xl': '15px',
  dialog: '18px',
  round: '50%',
} as const;

export const borders = {
  hairline: '1px',
  emphasis: '2px',
  strong: '3px',
} as const;

export const shadows = {
  floating: '0 2px 7px #0002',
  panel: '-15px 0 30px #0001',
  notice: '0 10px 40px #0004',
  dialog: '0 25px 110px #0007',
} as const;

export const motion = {
  duration: {
    fast: '0.13s',
    flash: '1.3s',
  },
  easing: {
    standard: 'ease-out',
  },
  transition: {
    button: 'background 0.13s, color 0.13s',
  },
  reduced: {
    media: 'prefers-reduced-motion: reduce',
    transition: 'none !important',
    animation: 'none !important',
  },
} as const;

export const breakpoints = {
  wide: '1550px',
  medium: '1250px',
  compact: '1100px',
  mobile: '760px',
} as const;

export const zIndex = {
  panel: 3,
  scrim: 6,
  people: 7,
  drawer: 8,
  notice: 30,
} as const;

export const opacity = {
  disabled: 0.52,
  placeholder: 0.88,
  hiddenToolbar: 0,
  visible: 1,
  sliderIdle: 0.4,
} as const;

export const iconography = {
  defaultSize: 18,
  sizes: [13, 14, 17, 18, 21, 22, 23, 24, 32],
  strokeWidth: 1.85,
  lineCap: 'round',
  lineJoin: 'round',
} as const;

export const layout = {
  baseFontSize: typography.fontSizes.base,
  denseFontSize: typography.fontSizes.lg,
  shell: {
    height: '100dvh',
    columns: {
      base: '76px 242px minmax(0, 1fr) 235px',
      hidePeople: '76px 242px minmax(0, 1fr)',
      wide: '80px 272px minmax(0, 1fr) 265px',
      compact: '68px 228px minmax(0, 1fr)',
    },
  },
  rail: {
    width: { base: '76px', wide: '80px', compact: '68px', mobile: '66px' },
    padding: '12px 0 18px',
    gap: spacing[12],
    brandSize: '44px',
    itemSize: '44px',
    itemRadius: radii['8xl'],
    chosenRadius: radii['6xl'],
    dividerWidth: '34px',
    dividerMargin: spacing[3],
    indicator: {
      left: '-16px',
      compactLeft: '-12px',
      width: '4px',
      height: '27px',
      radius: '0 8px 8px 0',
    },
  },
  side: {
    width: { base: '242px', wide: '272px', compact: '228px' },
    mobileDrawer: { left: '66px', width: 'min(245px, calc(100% - 88px))' },
    borderWidth: borders.hairline,
  },
  people: {
    width: { base: '235px', wide: '265px', compactDrawer: '245px' },
  },
  topbar: {
    height: '66px',
    mobileHeight: '55px',
    paddingInline: spacing[21],
    brandPaddingInline: spacing[16],
    mobilePaddingInline: spacing[9],
    gap: spacing[10],
    brandGap: spacing[2],
    borderWidth: borders.hairline,
  },
  composer: {
    padding: '8px 21px 20px',
    mobilePadding: '6px 9px 12px',
    radius: radii['7xl'],
    textAreaMinHeight: '26px',
    textAreaMaxHeight: '145px',
  },
  panel: {
    maxWidth: '360px',
    width: 'min(360px, 100%)',
    borderWidth: borders.hairline,
  },
  notice: {
    bottom: spacing[18],
    padding: '10px 16px',
    radius: radii['3xl'],
    maxMobileWidth: '92vw',
  },
  dialog: {
    width: 'min(435px, 94vw)',
    fullWidth: 'min(870px, 94vw)',
    maxHeight: '92dvh',
    fullMaxHeight: '70dvh',
    radius: radii.dialog,
    padding: spacing[20],
    footerPadding: '0 20px 20px',
    gap: spacing[15],
  },
  welcome: {
    maxWidth: '520px',
    radius: radii.dialog,
    padding: '0 24px 28px',
    hillHeight: '160px',
    hillMargin: '0 -24px -28px',
  },
  media: {
    pictureMaxWidth: '480px',
    pictureWideWidth: '570px',
    pictureMaxHeight: '310px',
    fieldAspectRatio: '1100/470',
    videoWidth: 'min(230px, 29vw)',
    videoHeight: '132px',
    emoteHeight: '22px',
    audioWidth: '100%',
  },
  avatars: {
    default: 40,
    mobilePost: 33,
    dense: 30,
    railBrand: 44,
  },
} as const;

export const components = {
  button: {
    radius: radii.xl,
    gap: spacing[8],
    padding: spacing[0],
    hover: { background: 'var(--surface)', color: 'var(--text)' },
    disabled: { cursor: 'default', opacity: opacity.disabled },
    transition: motion.transition.button,
  },
  focusRing: {
    width: borders.emphasis,
    offset: spacing[2],
    color: 'var(--accent)',
  },
  inputs: {
    radius: radii['2xl'],
    background: 'var(--rail)',
    border: '1px solid var(--border)',
    padding: '10px 12px',
    fontSize: typography.fontSizes.base,
    fontWeight: typography.fontWeights.regular,
    color: 'var(--text)',
    checkbox: { size: '16px', accentColor: 'var(--purple)' },
    colorInput: { height: '38px', padding: spacing[3] },
  },
  headings: {
    h2: {
      fontSize: typography.fontSizes['2xl'],
      letterSpacing: typography.letterSpacing.tight,
    },
    h3: { fontSize: typography.fontSizes.xl },
    small: {
      fontSize: typography.fontSizes.sm,
      color: 'var(--sub)',
    },
    link: { color: 'var(--accent)' },
  },
  code: {
    fontFamily: typography.fontFamily.mono,
    fontSize: typography.fontSizes.md,
    lineHeight: typography.lineHeights.code,
    background: 'var(--rail)',
    radius: radii.md,
    padding: '3px 6px',
    blockPadding: spacing[12],
  },
  rail: {
    background: 'var(--rail)',
    padding: layout.rail.padding,
    gap: layout.rail.gap,
    divider: {
      width: layout.rail.dividerWidth,
      height: borders.hairline,
      background: 'var(--border)',
      margin: layout.rail.dividerMargin,
    },
  },
  server: {
    size: layout.rail.itemSize,
    radius: layout.rail.itemRadius,
    color: colors.server.text,
    background: `linear-gradient(145deg, ${colors.server.surfaceStart}, ${colors.server.surfaceEnd})`,
    chosen: {
      radius: layout.rail.chosenRadius,
      background: `linear-gradient(140deg, ${colors.server.chosenGradient[0]}, ${colors.server.chosenGradient[1]})`,
      color: colors.white,
    },
    add: {
      background: 'var(--field)',
      color: 'var(--sub)',
      border: `1px dashed var(--sub)`,
    },
    indicator: {
      position: 'absolute',
      left: layout.rail.indicator.left,
      width: layout.rail.indicator.width,
      height: layout.rail.indicator.height,
      background: 'var(--accent)',
      radius: layout.rail.indicator.radius,
    },
  },
  side: {
    background: 'var(--side)',
    borderColor: 'var(--border)',
    borderWidth: layout.side.borderWidth,
    navPadding: '14px 11px',
    hero: {
      width: '100%',
      height: '94px',
      mobileHeight: '75px',
      radius: radii['4xl'],
      overlay: colors.overlays.heroShade,
      overlayHover: colors.overlays.heroShadeHover,
      label: {
        padding: '10px 12px',
        fontSize: typography.fontSizes.xl,
        fontWeight: typography.fontWeights.heavy,
        color: colors.white,
      },
    },
    shorts: { padding: '11px 0', borderBottom: '1px solid var(--border)' },
    channel: {
      margin: '1px 0',
      radius: radii.lg,
      padding: '7px 10px',
      gap: spacing[11],
      fontSize: typography.fontSizes.lg,
      fontWeight: typography.fontWeights.medium,
      inactiveColor: 'var(--sub)',
      active: { background: 'var(--tint)', color: 'var(--text)' },
      badge: {
        marginLeft: 'auto',
        fontSize: typography.fontSizes.xs,
        padding: '0 5px',
        radius: radii.xl,
        background: 'var(--purple)',
        color: colors.white,
      },
      iconWidth: '29px',
    },
    caption: {
      fontSize: typography.fontSizes.xs,
      letterSpacing: typography.letterSpacing.caps,
      textTransform: 'uppercase',
      fontWeight: typography.fontWeights.heavy,
      margin: '17px 3px 5px',
      minHeight: '23px',
      rosterMargin: '16px 10px 4px',
    },
    live: { marginLeft: spacing[30], color: 'var(--green)' },
    status: {
      color: 'var(--green)',
      gap: spacing[7],
      fontSize: typography.fontSizes.sm,
      padding: '10px 16px',
      borderTop: '1px solid var(--border)',
    },
    me: {
      padding: spacing[14],
      borderTop: '1px solid var(--border)',
    },
    person: {
      padding: spacing[9],
      radius: radii.xl,
      gap: spacing[11],
    },
    avatar: {
      radius: radii.round,
      background: colors.avatars.background,
    },
    name: {
      strong: {
        fontSize: typography.fontSizes.lg,
        fontWeight: typography.fontWeights.semibold,
      },
      small: {
        fontSize: typography.fontSizes.sm,
        color: 'var(--sub)',
      },
    },
  },
  header: {
    title: { maxWidth: '42%', gap: spacing[9] },
    topic: {
      borderLeft: '1px solid var(--border)',
      paddingLeft: spacing[14],
      marginLeft: spacing[5],
      fontSize: typography.fontSizes.md,
      color: 'var(--sub)',
    },
    toolbar: { marginLeft: 'auto', gap: spacing[4] },
    search: {
      height: '33px',
      padding: '0 9px',
      fontSize: typography.fontSizes.md,
      color: 'var(--sub)',
      background: 'var(--side)',
      border: '1px solid var(--border)',
      margin: '0 5px',
      minWidth: '132px',
      compactMinWidth: '32px',
    },
    kbd: {
      fontFamily: 'system-ui',
      fontSize: typography.fontSizes.xs,
      marginLeft: 'auto',
      radius: radii.xs,
      color: 'var(--sub)',
      background: 'var(--field)',
      padding: '1px 5px',
    },
  },
  chat: {
    padding: '6px 0 12px',
    date: {
      margin: '16px 25px',
      gap: spacing[16],
      fontSize: typography.fontSizes.sm,
      fontWeight: typography.fontWeights.medium,
      color: 'var(--sub)',
      dividerHeight: borders.hairline,
    },
    post: {
      padding: '12px 25px',
      widePadding: '15px 30px',
      mobilePadding: '12px 13px',
      densePaddingBlock: spacing[5],
      hoverBackground: 'color-mix(in srgb, var(--surface), transparent 44%)',
      bodyGap: spacing[14],
      mobileBodyGap: spacing[10],
    },
    author: {
      gap: spacing[8],
      margin: '-1px 0 2px',
      fontSize: typography.fontSizes.base,
      fontWeight: typography.fontWeights.bold,
      timeSize: typography.fontSizes.xs,
    },
    content: {
      lineHeight: typography.lineHeights.content,
      color: 'var(--body)',
      mobileFontSize: typography.fontSizes.lg,
    },
    quote: {
      maxWidth: '85%',
      margin: '0 0 4px 24px',
      color: 'var(--sub)',
      fontSize: typography.fontSizes.sm,
    },
    tools: {
      right: spacing[20],
      top: '-12px',
      mobileTop: spacing[7],
      mobileRight: spacing[8],
      background: 'var(--side)',
      padding: spacing[2],
      shadow: shadows.floating,
      radius: radii['2xl'],
      border: '1px solid var(--border)',
      mobileButtonHeight: '23px',
    },
    pinned: {
      background: colors.highlight.pinnedBackground,
      borderLeft: `${borders.emphasis} solid ${colors.highlight.pinnedBorder}`,
    },
    flash: {
      animation: `flash ${motion.duration.flash} ${motion.easing.standard}`,
      highlight: 'var(--tint)',
    },
    picture: {
      marginTop: spacing[11],
      radius: radii['5xl'],
      maxWidth: '100%',
      maxWidthValue: layout.media.pictureMaxWidth,
      maxHeight: layout.media.pictureMaxHeight,
    },
    reactions: { gap: spacing[6], marginTop: spacing[9] },
    reaction: {
      height: '29px',
      radius: radii.xl,
      border: '1px solid var(--border)',
      background: 'var(--field)',
      padding: '0 9px',
      fontSize: typography.fontSizes.base,
      gap: spacing[6],
      countFontSize: typography.fontSizes.sm,
      countFontWeight: typography.fontWeights.semibold,
      mine: {
        background: 'var(--tint)',
        borderColor: 'var(--purple)',
        color: 'var(--accent)',
      },
    },
    thread: {
      color: 'var(--accent)',
      marginTop: spacing[8],
      fontSize: typography.fontSizes.md,
    },
  },
  composer: {
    padding: layout.composer.padding,
    mobilePadding: layout.composer.mobilePadding,
    background: 'var(--field)',
    gap: spacing[6],
    mobileGap: spacing[3],
    paddingInner: '10px 11px',
    mobilePaddingInner: spacing[6],
    radius: layout.composer.radius,
    border: '1px solid color-mix(in srgb, var(--sub) 12%, transparent)',
    focusBorder: 'var(--purple)',
    buttonSize: '32px',
    mobileButtonSize: '28px',
    sendButton: {
      size: '36px',
      marginLeft: spacing[4],
      radius: radii['3xl'],
      background: 'var(--purple)',
      color: colors.white,
    },
    textArea: {
      padding: '2px 5px',
      minHeight: layout.composer.textAreaMinHeight,
      maxHeight: layout.composer.textAreaMaxHeight,
      mobileFontSize: typography.fontSizes.xl,
    },
  },
  context: {
    row: {
      padding: '3px 12px',
      background: 'var(--surface)',
      fontSize: typography.fontSizes.md,
    },
  },
  panel: {
    width: layout.panel.width,
    background: 'var(--side)',
    borderLeft: '1px solid var(--border)',
    shadow: shadows.panel,
    zIndex: zIndex.panel,
    input: { margin: spacing[10], fontSize: typography.fontSizes.md },
    results: { padding: spacing[10] },
    resultButton: {
      gap: spacing[4],
      padding: spacing[12],
      borderBottom: '1px solid var(--border)',
      fontSize: typography.fontSizes.lg,
    },
  },
  emptyState: {
    padding: '55px 20px',
    color: 'var(--sub)',
    headingColor: 'var(--text)',
    iconColor: 'var(--accent)',
  },
  mention: {
    background: 'var(--tint)',
    color: 'var(--accent)',
    radius: radii.xs,
    padding: '0 3px',
  },
  spoilers: {
    hidden: { color: 'transparent', background: 'var(--sub)' },
    revealed: { color: 'inherit', background: 'var(--field)' },
  },
  cards: {
    filePollJoinRibbon: {
      padding: spacing[14],
      margin: '10px 0',
      background: 'var(--surface)',
      border: '1px solid var(--border)',
      radius: radii['5xl'],
    },
    file: { gap: spacing[10] },
    poll: { maxWidth: '430px', gap: spacing[7] },
    pollOption: {
      padding: '8px 12px',
      fontSize: typography.fontSizes.lg,
      border: '1px solid var(--border)',
      votedBorder: 'var(--purple)',
      gradient: 'linear-gradient(to right, var(--tint) var(--share), var(--field) var(--share))',
    },
    joinRibbonMargin: '12px 20px',
  },
  dialog: {
    width: layout.dialog.width,
    fullWidth: layout.dialog.fullWidth,
    maxHeight: layout.dialog.maxHeight,
    padding: spacing[0],
    border: '1px solid var(--border)',
    radius: layout.dialog.radius,
    background: 'var(--bg)',
    shadow: shadows.dialog,
    backdrop: {
      background: colors.overlays.dialogBackdrop,
      backdropFilter: 'blur(4px)',
    },
  },
  form: {
    padding: spacing[20],
    gap: spacing[15],
    paragraphColor: 'var(--body)',
    footer: {
      justifyContent: 'flex-end',
      gap: spacing[10],
      padding: layout.dialog.footerPadding,
    },
    label: {
      fontSize: typography.fontSizes.md,
      fontWeight: typography.fontWeights.semibold,
      color: 'var(--sub)',
      gap: spacing[6],
    },
    error: {
      color: 'var(--red)',
      border: '1px solid var(--red)',
      radius: radii['2xl'],
      padding: '10px 12px',
      fontSize: typography.fontSizes.md,
    },
    progress: {
      gap: spacing[6],
      fontSize: typography.fontSizes.md,
      color: 'var(--sub)',
      barHeight: '6px',
      accentColor: 'var(--accent)',
    },
    button: {
      padding: '9px 14px',
      fontSize: typography.fontSizes.lg,
      fontWeight: typography.fontWeights.emphasis,
      background: 'var(--field)',
    },
    primary: {
      background: 'var(--purple)',
      color: colors.white,
      hoverFilter: 'brightness(1.08)',
    },
    danger: {
      color: 'var(--red)',
      iconBackground: colors.state.dangerStrong,
      iconColor: colors.white,
    },
    emojiGrid: { gap: spacing[4], columns: 7 },
    faceGrid: { gap: spacing[4], columns: 8, checkedOutline: '3px solid var(--accent)' },
  },
  notice: {
    bottom: layout.notice.bottom,
    background: 'var(--field)',
    border: '1px solid var(--purple)',
    badBorder: 'var(--red)',
    shadow: shadows.notice,
    padding: layout.notice.padding,
    radius: layout.notice.radius,
    zIndex: zIndex.notice,
    fontSize: typography.fontSizes.lg,
    mobileWidth: layout.notice.maxMobileWidth,
  },
  call: {
    background: 'var(--rail)',
    padding: spacing[12],
    maxHeight: '45vh',
    gap: spacing[10],
    stageFigure: {
      background: 'var(--surface)',
      radius: radii['3xl'],
    },
    video: {
      width: layout.media.videoWidth,
      height: layout.media.videoHeight,
    },
    caption: {
      bottom: spacing[6],
      left: spacing[7],
      fontSize: typography.fontSizes.sm,
      background: colors.overlays.stageCaption,
      color: colors.white,
      padding: '3px 6px',
      radius: radii.sm,
    },
    selected: { background: 'var(--tint)', color: 'var(--accent)' },
    speaking: { color: 'var(--green)' },
  },
  splash: {
    welcomeBackground: 'var(--side)',
    welcomeMaxWidth: layout.welcome.maxWidth,
    welcomeBorder: '1px solid var(--border)',
    welcomeRadius: layout.welcome.radius,
    welcomePadding: layout.welcome.padding,
    hillHeight: layout.welcome.hillHeight,
    hillMargin: layout.welcome.hillMargin,
    actionsMarginTop: spacing[18],
    buttonMarginTop: spacing[12],
  },
  responsive: {
    wide: {
      media: `(min-width: ${breakpoints.wide})`,
      columns: layout.shell.columns.wide,
      postPadding: '15px 30px',
      pictureWidth: layout.media.pictureWideWidth,
    },
    medium: {
      media: `(max-width: ${breakpoints.medium})`,
      searchMinWidth: '32px',
      hide: ['.search span', 'kbd', '.topic'],
    },
    compact: {
      media: `(max-width: ${breakpoints.compact})`,
      columns: layout.shell.columns.compact,
      peopleDrawerWidth: layout.people.width.compactDrawer,
      peopleZIndex: zIndex.people,
      scrimBackground: colors.overlays.scrim,
      serverIndicatorLeft: layout.rail.indicator.compactLeft,
    },
    mobile: {
      media: `(max-width: ${breakpoints.mobile})`,
      topbarHeight: layout.topbar.mobileHeight,
      topbarPaddingInline: layout.topbar.mobilePaddingInline,
      railWidth: layout.rail.width.mobile,
      sideDrawer: layout.side.mobileDrawer,
      scrimBackground: colors.overlays.scrimStrong,
      drawerZIndex: zIndex.drawer,
      postPadding: '12px 13px',
      bodyGap: spacing[10],
      avatarSize: layout.avatars.mobilePost,
      bodyFontSize: typography.fontSizes.lg,
      composerPadding: layout.composer.mobilePadding,
      writePadding: spacing[6],
      writeButtonSize: '28px',
      textAreaFontSize: typography.fontSizes.xl,
      toolsTop: spacing[7],
      toolsRight: spacing[8],
      toolsButtonHeight: '23px',
      quoteToolsTop: '25px',
      heroHeight: '75px',
      noticeWidth: layout.notice.maxMobileWidth,
    },
    reducedMotion: {
      media: motion.reduced.media,
      transition: motion.reduced.transition,
      animation: motion.reduced.animation,
    },
  },
} as const;

export const designTokens = {
  themeNames,
  defaultTheme,
  themeColors,
  themeOverrides,
  themeColorSchemes,
  colors,
  typography,
  spacing,
  radii,
  borders,
  shadows,
  motion,
  breakpoints,
  zIndex,
  opacity,
  iconography,
  layout,
  components,
} as const;

export type DesignTokens = typeof designTokens;
export type ThemeTokens = (typeof themeColors)[ThemeName];
export type ComponentTokens = typeof components;
