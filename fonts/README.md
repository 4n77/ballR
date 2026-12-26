# Fonts

The public site uses Sora (SIL Open Font License), loaded from the `@fontsource/sora` package.

The design font, Reflow Sans DEMO (ExtraBold), is licensed for personal use only, so it is not
committed and is never published. To use it locally, put the file here as `ReflowSans.ttf`.
`vite.config.ts` detects it and the app puts it ahead of Sora, which fills any missing glyphs.
