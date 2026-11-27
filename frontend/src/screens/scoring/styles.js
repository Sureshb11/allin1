// ScoringScreen's two stylesheets: the live scoring surface (makeStyles) and
// the pre-scoring setup (makeSetup). Moved here unchanged.
import { Platform, StyleSheet } from 'react-native';
import { type, type as typeScale, radius as radiusScale } from '../../theme/tokens';
import { cricketColors } from '../../theme/cricketColors';

export const makeStyles = (DS) => {
  const CK = cricketColors(DS);
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  // Landscape (phone on a tripod): scoreboard + crease on the left, run pad on the right.
  landRoot: { flexDirection: 'row' },
  landLeft: { flex: 1.1, borderRightWidth: 1, borderRightColor: DS.line },
  landRight: { flex: 1 },
  landScroll: { flexGrow: 1 },
  // No-scroll: the content column fills the space between the scoreboard header
  // and tab bar; the scoring grid flexes to take whatever's left.
  body: { flex: 1, paddingTop: 8 },
  topBarRight: { flexDirection: 'row', gap: 8 },
  topBarBtn: { width: 32, height: 32, borderRadius: radiusScale.sm, alignItems: 'center', justifyContent: 'center' },

  // ── Scoreboard header — compact top bar + score + this-over ──
  scoreboard: {
    backgroundColor: DS.surfaceLow, paddingTop: 42, paddingHorizontal: 16, paddingBottom: 9,
    borderBottomWidth: 1, borderBottomColor: DS.line,
  },
  // Compact top bar: back · teams · LIVE · actions
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  topTeams: { fontSize: typeScale.footnote.fontSize, letterSpacing: 0.5 },
  topTeamActive: { color: DS.textPrimary, fontWeight: '900' },
  topVs: { color: DS.textMuted, fontSize: typeScale.micro.fontSize, fontWeight: '700' },
  topTeamDim: { color: DS.textMuted, fontWeight: '800' },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: DS.tintDanger, borderRadius: radiusScale.full, paddingHorizontal: 7, paddingVertical: 2 },
  liveDot: { width: 5, height: 5, borderRadius: radiusScale.full, backgroundColor: DS.live },
  liveTagText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.live, letterSpacing: 0.6 },

  sbScoreRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  sbTeam: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 1 },
  scoreRow: { flexDirection: 'row', alignItems: 'flex-end' },
  scoreMain: { fontSize: typeScale.display.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -1.2, lineHeight: 46 },
  scoreWkts: { color: DS.textMuted },
  scoreOvers: { fontSize: typeScale.body.fontSize, color: DS.textMuted, fontWeight: '700', marginBottom: 5, marginLeft: 4 },
  sbRatesCol: { alignItems: 'flex-end', gap: 4, marginTop: 3 },
  sbRates: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sbRate: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted },
  sbRateNumCrr: { color: DS.lime, fontWeight: '900' },
  sbRateNum: { color: DS.textVariant, fontWeight: '900' },   // PROJ — quieter than CRR
  sbScorecardLink: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.blue },
  // 2nd-innings chase pill: need · balls · RRR, loud.
  chaseStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 6, backgroundColor: DS.tintDanger, borderRadius: radiusScale.sm, paddingHorizontal: 10, paddingVertical: 4 },
  chaseNeed: { fontSize: typeScale.footnote.fontSize, fontWeight: '900', color: DS.coral, letterSpacing: 0.5 },
  chaseBig: { fontSize: typeScale.body.fontSize, fontWeight: '900', color: DS.coral },
  chaseNum: { fontWeight: '900', color: DS.coral },
  chaseMeta: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.coral },
  chaseSep: { width: 3, height: 3, borderRadius: radiusScale.full, backgroundColor: DS.coral, opacity: 0.5 },
  resultPill: { marginTop: 8, backgroundColor: DS.lime, borderRadius: radiusScale.full, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' },
  resultText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.bg },

  // "This over" tracker band — meta line (label + running runs) over a
  // full-width chips row.
  sbOverBox: {
    marginTop: 10, backgroundColor: DS.surface, borderRadius: radiusScale.md,
    borderWidth: 1, borderColor: DS.line, paddingTop: 7, paddingBottom: 8, paddingHorizontal: 10, gap: 8,
  },
  sbOverMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  overAccentTick: { width: 3, height: 11, borderRadius: radiusScale.full, backgroundColor: DS.lime },
  // The one thing in this row that MAY be trimmed. Priority when the width runs
  // out is: the run total holds (it is the reading), the status pills hold (they
  // are already icons), and this gives way — a band showing ball chips under a
  // green tick is obviously the current over even if the words are clipped.
  overLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textVariant, letterSpacing: 1.1, flexShrink: 1 },
  // flexShrink 0: the runs in this over are the reading the whole band exists
  // for, and it must not be what collapses when something else is added beside
  // it. Anything new in this row has to earn its width against the pills, not
  // against the score.
  overSummary: { flexShrink: 0, textAlign: 'right', paddingLeft: 6 },
  overSummaryRuns: { fontSize: typeScale.callout.fontSize, fontWeight: '900', color: DS.lime, letterSpacing: -0.2 },
  overSummaryUnit: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 0.2 },

  // ── Crease panel — striker (lit) / non-striker / bowler ──
  creasePanel: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, marginHorizontal: 16, paddingHorizontal: 12, paddingVertical: 2, marginBottom: 6 },
  creaseRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  // On-strike batter is lifted with a faint lime wash + rounded ends so the eye
  // lands on who's facing without reading names.
  creaseStrikerRow: { backgroundColor: DS.tintAccent, borderRadius: radiusScale.md, marginHorizontal: -6, paddingHorizontal: 6 },
  creaseAvatar: { marginLeft: -2 },
  creaseRowDivider: { paddingTop: 3 },
  pnrRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5, marginTop: 2, borderTopWidth: 1, borderTopColor: DS.line },
  pnrLabel: { fontSize: type.micro.fontSize, fontWeight: '800', letterSpacing: 1, color: DS.textMuted },
  pnrFig: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textPrimary },
  pnrFigSub: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted },
  creaseBowlerRow: { borderTopWidth: 1, borderTopColor: DS.line },
  // The bundled font is single-weight (see res/font/selawik.xml — every weight
  // maps to Regular), so "bold" can't come from fontWeight. The striker is
  // emphasised the way the rest of the app does it — larger + full-ink — while
  // the non-striker/bowler sit smaller + muted. Explicit lineHeight so the row
  // can't clip the name's ascenders.
  creaseName: { flex: 1, fontSize: typeScale.callout.fontSize, lineHeight: 21, color: DS.textMuted },
  creaseStriker: { flex: 1, fontSize: typeScale.body.fontSize, lineHeight: 22, color: DS.textPrimary },
  // Superscript "on strike" asterisk: smaller than the name and lime; the '*'
  // glyph already sits high in the line box, so a smaller one reads as a raised
  // exponent (like x² / x³) after the name.
  strikerMark: { fontSize: typeScale.micro.fontSize, fontWeight: '900', color: DS.lime },
  creaseFig: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textMuted, marginRight: 4 },
  creaseFigLit: { color: DS.lime },

  // Extra action row
  extraRow: { flexDirection: 'row', gap: 6, marginHorizontal: 16, marginBottom: 6 },
  // Dropping PEN 5 gave this row a whole slot back. It goes to the four extras
  // (all flex:1) as a taller target and a bigger label — these are hit every
  // over, and at 10.5pt in a sixth of the row they were the smallest live
  // controls on the screen.
  extraBtn: {
    flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 11,
    alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1, borderColor: DS.line,
  },
  extraBtnText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textVariant, letterSpacing: 0.3, textAlign: 'center' },
  // UNDO is a correction control, not an extra — coral-tinted so it reads apart
  // from the neutral WD/NB/BYE/LB buttons beside it, and its label carries the
  // last delivery (what it will remove).
  undoBtn: { flex: 2, flexDirection: 'row', gap: 4, paddingHorizontal: 4, backgroundColor: DS.tintDanger, borderColor: DS.borderDanger },
  undoBtnText: { color: DS.coral },

  // Full-width wicket button
  wicketBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 6, backgroundColor: DS.coral, borderRadius: radiusScale.lg, paddingVertical: 13,
  },
  wicketBtnText: { fontSize: typeScale.footnote.fontSize, fontWeight: '900', color: DS.onBlue, letterSpacing: 2 },
  wicketIcon: { width: 22, height: 22, resizeMode: 'contain' },

  // Change Bowler — slim secondary button under WICKET, always shown.
  changeBowlerBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    marginHorizontal: 16, marginBottom: 6, paddingVertical: 10, borderRadius: radiusScale.md,
    backgroundColor: DS.tintAccent, borderWidth: 1, borderColor: DS.borderAccent,
  },
  changeBowlerText: { fontSize: typeScale.caption.fontSize, fontWeight: '900', color: DS.lime, letterSpacing: 1.5 },

  // Penalty-reason option (5 Penalty Runs sheet)
  penaltyOption: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: DS.surfaceHigh,
    borderRadius: radiusScale.lg, borderWidth: 1, borderColor: DS.line, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 4,
  },
  penaltyOptionEmoji: { fontSize: typeScale.title2.fontSize },
  penaltyOptionLabel: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary },
  penaltyOptionSub: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 2 },
  penaltyOptionPlus: { fontSize: typeScale.headline.fontSize, fontWeight: '900', color: DS.lime },

  // Run chips (extra + runs sheet)
  // Six chips per row now (3 and 5 were added), so they're tighter than the old
  // four — still a comfortable target, just less air around the number.
  runChips: { flexDirection: 'row', gap: 7, marginBottom: 8 },
  runChip: { flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, paddingVertical: 15, alignItems: 'center' },
  runChipNum: { fontSize: typeScale.title3.fontSize, fontWeight: '900', color: DS.textPrimary },
  // "Other runs" sheet — 0–7 wraps onto two rows of four.
  runChipsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  runChipGrid: {
    width: '22.6%', backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg,
    paddingVertical: 15, alignItems: 'center',
  },

  // Wicket-type chips (3-per-row grid, same look as the +runs popup)
  wktChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  wktChip: {
    width: '30.6%', backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, paddingVertical: 16,
    alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  wktChipText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary, textTransform: 'capitalize', textAlign: 'center' },

  // 3×3 Grid — flexes to fill the space left below the score/players.
  // minHeight kept modest so the WICKET + END buttons below are always on-screen.
  grid: { flex: 1, marginHorizontal: 16, gap: 9, marginBottom: 9, minHeight: 132 },
  gridRow: { flex: 1, flexDirection: 'row', gap: 9 },
  sunPill: {
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: radiusScale.full,
    borderWidth: 1, borderColor: DS.line, backgroundColor: DS.surfaceHigh,
  },
  sunPillOn: { backgroundColor: DS.lime, borderColor: DS.lime },
  sunPillText: { fontSize: typeScale.micro.fontSize, fontWeight: '900', color: DS.textMuted, letterSpacing: 1 },
  sunPillTextOn: { color: DS.bg },

  // Applied to whole blocks while a delivery is in flight. Opacity only — no
  // size or layout change — so nothing shifts under a finger that is already
  // moving toward the next button.
  busyBlock: { opacity: 0.42 },

  gridBtn: {
    flex: 1, borderRadius: radiusScale.lg,
    alignItems: 'center', justifyContent: 'center', gap: 2
  },
  // The three run-button treatments, from the shared cricket palette.
  //
  // FOUR was DS.blueDeep — a colour the design system explicitly retired ("blue
  // is gone", ThemeContext) and which nothing else in the app uses for a
  // boundary. So a four was blue here, green on the wagon wheel and green again
  // in the scorecard commentary: three answers to one question.
  //
  // Six carries MORE weight than four rather than a different hue, which is the
  // hierarchy a scorer actually needs — the two events are related, and one is
  // bigger.
  gridBtnDot: { backgroundColor: DS.surfaceHigh, borderWidth: 1, borderColor: DS.line },
  gridBtnFour: { backgroundColor: CK.four },
  gridBtnSix: { backgroundColor: CK.six, borderWidth: 1, borderColor: CK.six },
  gridBtnWide: { backgroundColor: DS.tintDanger },
  gridBtnWicket: { backgroundColor: DS.wicketBg },
  gridBtnNum: { fontSize: typeScale.title1.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -1 },
  gridBtnLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1 },
  gridBtnWideText: { color: DS.coral },

  // Over tracker
  overSection: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: 16, marginBottom: 8
  },
  overSectionLabel: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.8 },
  syncPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radiusScale.full, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1 },
  syncPillSaving: { backgroundColor: DS.surfaceHigh, borderColor: DS.surfaceHighest },
  syncPillOk: { backgroundColor: DS.tintAccent, borderColor: DS.borderAccent },
  syncPillFail: { backgroundColor: DS.tintDanger, borderColor: DS.coral },
  syncPillText: { fontSize: type.micro.fontSize, fontWeight: '900', letterSpacing: 0.8 },
  // Icon-only variant of syncPill, for the two BALL INTELLIGENCE controls.
  //
  // They are persistent status, not news: SYNCED appears for a second after a
  // ball and goes, but these sit in the row all match. Spelling out "BI ON" and
  // "SHOT" beside it cost about 70dp of a ~340dp row, and the thing that gave
  // way was the over's run total — which is cricket, and outranks both. Colour
  // carries the state (lime = capturing, muted = paused) and the accessibility
  // label carries the words.
  pillIcon: {
    width: 26, height: 22, alignItems: 'center', justifyContent: 'center',
    borderRadius: radiusScale.full, borderWidth: 1,
  },
  freeHitPill: { backgroundColor: DS.limeBright, borderRadius: radiusScale.full, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'center' },
  freeHitText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.bg, letterSpacing: 0.8 },
  overBalls: { flexDirection: 'row', gap: 5 },
  overBall: { minWidth: 32, height: 32, paddingHorizontal: 4, borderRadius: radiusScale.sm, alignItems: 'center', justifyContent: 'center' },
  // Latest delivery: a coloured ring + slight scale, as tap confirmation.
  overBallLast: { borderWidth: 2, transform: [{ scale: 1.12 }] },
  overBallEmpty: { backgroundColor: DS.surfaceHighest, borderWidth: 1, borderColor: DS.line },
  overBallDot: { width: 5, height: 5, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest },
  overBallText: { fontSize: typeScale.callout.fontSize, fontWeight: '800' },

  // Momentum bar
  momentumSection: { marginHorizontal: 16, marginBottom: 12 },
  momentumBar: { height: 6, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.full, overflow: 'hidden', marginBottom: 4 },
  momentumFill: { height: '100%', backgroundColor: DS.lime, borderRadius: radiusScale.xs },
  momentumLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  momentumLabelLeft: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.lime, letterSpacing: 0.8 },
  momentumLabelRight: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.coral, letterSpacing: 0.8 },

  // Settings sheet / end-reason rows
  settingRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 15, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: DS.line,
  },
  settingText: { flex: 1, fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
  settingTextNoFlex: { fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
  // Armed-but-not-committed row in the end-innings / retire sheets.
  settingRowPicked: { backgroundColor: DS.tintAccent, borderRadius: radiusScale.md, paddingHorizontal: 10, marginHorizontal: -6 },
  settingRowPickedDanger: { backgroundColor: DS.tintDanger, borderRadius: radiusScale.md, paddingHorizontal: 10, marginHorizontal: -6 },
  settingHint: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textMuted, marginRight: 2 },

  // Short Run confirm dialog
  shortRunCalc: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 18 },
  shortRunCalcNum: { fontSize: typeScale.largeTitle.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -1 },
  yesNoRow: { flexDirection: 'row', gap: 10 },
  yesNoBtn: { flex: 1, borderRadius: radiusScale.lg, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  noBtn: { backgroundColor: DS.surfaceHigh },
  noBtnText: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textVariant },
  yesBtn: { backgroundColor: DS.coral },
  yesBtnText: { fontSize: typeScale.subhead.fontSize, fontWeight: '900', color: DS.onBlue },

  // "Add from squad" button (batsman/bowler pickers)
  squadAddBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 8, paddingVertical: 12, borderRadius: radiusScale.md,
    borderWidth: 1, borderColor: DS.lime, borderStyle: 'dashed',
  },
  squadAddText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.lime, letterSpacing: 0.3 },

  // ── OVER COMPLETE sheet — the between-overs break ──
  // Taller than the stock 60% sheet: this one carries the over, the bowler, the
  // crease and the match state, and the two buttons sit below the scroll.
  ocSheet: { maxHeight: '88%' },
  ocHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  ocTitle: { fontSize: typeScale.headline.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: 1 },
  ocSub: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textVariant, marginTop: 2 },
  ocSubNum: { fontSize: typeScale.subhead.fontSize, fontWeight: '900', color: DS.lime },
  ocMaiden: { backgroundColor: DS.lime, borderRadius: radiusScale.full, paddingHorizontal: 9, paddingVertical: 3 },
  ocMaidenText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.bg, letterSpacing: 0.9 },
  ocBalls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  ocCard: {
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, padding: 11,
    gap: 7, marginBottom: 8, borderWidth: 1, borderColor: DS.line,
  },
  ocStateCard: { borderLeftWidth: 3, borderLeftColor: DS.lime },
  ocRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  ocRowName: { flex: 1, fontSize: typeScale.callout.fontSize, fontWeight: '600', color: DS.textPrimary },
  ocRowNameStrike: { fontWeight: '900' },
  ocRowFig: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textVariant },
  ocRowFigSub: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted },
  ocRowFigLit: { color: DS.lime },
  ocRowNote: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.7 },
  ocScore: { flex: 1, fontSize: typeScale.title3.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -0.3 },
  ocScoreSub: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textVariant, letterSpacing: 0 },
  ocChase: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textVariant },
  ocChaseLit: { fontWeight: '900', color: DS.lime },

  // "Continue scoring" — commits the armed pick in the batsman/bowler pickers.
  confirmBtn: {
    backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingVertical: 14,
    marginTop: 10, alignItems: 'center',
  },
  confirmBtnOff: { backgroundColor: DS.surfaceHighest },
  // Destructive variant — ending an innings/match, or retiring a batter OUT.
  confirmBtnDanger: { backgroundColor: DS.coral },
  confirmBtnText: { fontSize: type.subhead.fontSize, fontWeight: '900', color: DS.bg, letterSpacing: 0.3, textAlign: 'center' },
  confirmBtnSub: { fontSize: type.footnote.fontSize, fontWeight: '700', letterSpacing: 0 },
  confirmBtnTextOff: { color: DS.textMuted },

  // Match complete
  completeActions: { marginHorizontal: 16, gap: 10 },
  resultCard: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 14, gap: 8, borderLeftWidth: 4, borderLeftColor: DS.lime },
  resultCardText: { fontSize: typeScale.body.fontSize, fontWeight: '900', color: DS.textPrimary },
  mvpRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mvpText: { flex: 1, fontSize: typeScale.caption.fontSize, color: DS.textMuted, fontWeight: '600' },
  mvpName: { color: DS.textPrimary, fontWeight: '800' },
  mvpStat: { color: DS.lime, fontWeight: '700' },
  completeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, borderRadius: radiusScale.lg, paddingVertical: 16
  },
  completeBtnText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', letterSpacing: 0.5 },

  // Bottom tab
  tabBar: {
    flexDirection: 'row', backgroundColor: DS.surfaceLow,
    paddingBottom: 16, paddingTop: 10, borderTopWidth: 0
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  tabLabel: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 0.5 },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: DS.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: DS.surfaceLow, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    // 60% clipped the longer sheets — More Options' Close sat under the home
    // indicator, unreachable. Room to grow, and clear of the indicator.
    padding: 20, paddingBottom: Platform.OS === 'ios' ? 36 : 20, maxHeight: '88%'
  },
  modalHandle: { width: 40, height: 4, backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.full, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textPrimary, marginBottom: 6, textAlign: 'center' },
  modalSub: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textMuted, marginBottom: 14, textAlign: 'center' },
  rainLabel: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 0.3, marginTop: 6 },
  rainInput: { marginTop: 6, borderWidth: 1, borderColor: DS.border, borderRadius: radiusScale.md, paddingHorizontal: 14, paddingVertical: 10, fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textPrimary, backgroundColor: DS.surfaceHigh },
  rainHint: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 4, marginBottom: 8 },
  rainParBox: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: DS.border },
  rainParBtn: { paddingHorizontal: 16, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center' },
  rainParBtnTxt: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  dropRunsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 14, justifyContent: 'center' },
  dropRunBtn: {
    width: 62, height: 56, borderRadius: radiusScale.lg, alignItems: 'center', justifyContent: 'center',
    backgroundColor: DS.surfaceHigh, borderWidth: 1.5, borderColor: DS.border,
  },
  dropRunText: { fontSize: typeScale.title3.fontSize, fontWeight: '900', color: DS.textPrimary },
  directHitRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 11, paddingHorizontal: 12, marginBottom: 10,
    borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.border,
  },
  directHitRowOn: { borderColor: DS.lime, backgroundColor: DS.tintAccent },
  directHitLabel: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  directHitHint: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 2 },

  // Run-out flow: segmented pickers (what was bowled / runs completed / how they
  // were credited) and the secondary line under a choice that spells out its
  // consequence — who ends up on strike.
  fieldLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1, marginTop: 8, marginBottom: 8 },
  segRow: { flexDirection: 'row', gap: 6 },
  segBtn: { flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  segWide: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 11, paddingHorizontal: 12, alignItems: 'center', marginTop: 6 },
  segBtnOn: { backgroundColor: DS.lime },
  segText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textVariant, textAlign: 'center' },
  segTextOn: { color: DS.bg },
  rowHint: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 2 },
  playerOption: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  playerAvatar: { width: 38, height: 38, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  playerInitial: { fontSize: typeScale.body.fontSize, fontWeight: '800', color: DS.textPrimary },
  playerOptionPicked: {
    backgroundColor: DS.tintAccent, borderRadius: radiusScale.md,
    paddingHorizontal: 10, marginHorizontal: -10,
  },
  playerName: { flex: 1, fontSize: typeScale.subhead.fontSize, fontWeight: '500', color: DS.textPrimary },
  playerNamePicked: { fontWeight: '800', color: DS.lime },
  modalClose: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 13, marginTop: 12, alignItems: 'center' },
  modalCloseText: { fontSize: typeScale.callout.fontSize, fontWeight: '700', color: DS.textMuted }
});
};

// Landscape adjustments, layered over the portrait styles so portrait never changes.
// The status bar is hidden sideways, so the headers' fixed top padding (room for it)
// becomes the safe-area top; the notch / Dynamic Island side gets its inset; the
// sheets centre at a readable width and drop their height cap — SheetModal scrolls
// them instead.
export const landscapeStyles = (styles, setup, insets) => {
  const side = { paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right };
  return {
    styles: {
      ...styles,
      scoreboard: [styles.scoreboard, { paddingTop: 8 + insets.top, paddingLeft: 16 + insets.left, borderBottomWidth: 0 }],
      creasePanel: [styles.creasePanel, { marginLeft: 16 + insets.left, marginTop: 8 }],
      modalOverlay: [styles.modalOverlay, { alignItems: 'center', paddingLeft: insets.left, paddingRight: insets.right }],
      modalSheet: [styles.modalSheet, { width: '100%', maxWidth: 640, maxHeight: 100000 }],
      ocSheet: [styles.ocSheet, { maxHeight: 100000 }],
    },
    setup: {
      ...setup,
      header: [setup.header, { paddingTop: 12 + insets.top }, side],
      body: [setup.body, side],
    },
  };
};

export const makeSetup = (DS) => StyleSheet.create({
  slotsContainer: { paddingHorizontal: 16, marginTop: 10 },
  batterSlots: { flexDirection: 'column', gap: 12 },
  slotCard: {
    backgroundColor: DS.surfaceLow, borderRadius: radiusScale.md, padding: 16,
    borderWidth: 1, borderColor: DS.border
  },
  slotLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textVariant, letterSpacing: 1, marginBottom: 10 },
  slotEmpty: { flexDirection: 'row', alignItems: 'center', gap: 6, opacity: 0.7 },
  slotEmptyText: { fontSize: typeScale.callout.fontSize, color: DS.textMuted, fontWeight: '600' },
  slotFilled: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  slotAvatar: { width: 34, height: 34, borderRadius: radiusScale.sm, alignItems: 'center', justifyContent: 'center' },
  slotAvatarText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  slotName: { flex: 1, fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
  swapBtn: {
    width: 36, height: 36, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest,
    alignItems: 'center', justifyContent: 'center', zIndex: 10,
    alignSelf: 'center', marginTop: -20, marginBottom: -20,
    borderWidth: 1, borderColor: DS.border
  },
  modalRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: DS.border
  },
  modalAvatar: {
    width: 40, height: 40, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest,
    alignItems: 'center', justifyContent: 'center', marginRight: 12
  },
  modalAvatarText: { fontSize: typeScale.body.fontSize, fontWeight: '800', color: DS.textPrimary },
  modalRowName: { fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
  modalRowRole: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 2 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: DS.surfaceLow, paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16
  },
  backBtn: {
    width: 38, height: 38, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh,
    alignItems: 'center', justifyContent: 'center'
  },
  headerTitle: { fontSize: typeScale.headline.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: 0.5 },
  headerSub: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 2 },

  body: { padding: 16, gap: 8, paddingBottom: 32 },

  inningsBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: DS.tintAccent, borderRadius: radiusScale.md, padding: 12, marginBottom: 8
  },
  inningsText: { fontSize: typeScale.callout.fontSize, fontWeight: '700', color: DS.lime },

  section: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 14, marginBottom: 4 },
  sectionLabel: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  playerRow: { flexDirection: 'row', gap: 10, paddingRight: 8 },
  playerChip: {
    alignItems: 'center', gap: 6, padding: 10,
    backgroundColor: DS.surfaceLow, borderRadius: radiusScale.lg, minWidth: 72
  },
  playerChipActive: { backgroundColor: DS.tintAccent, borderWidth: 1.5, borderColor: DS.lime },
  chipAvatar: { width: 40, height: 40, borderRadius: radiusScale.md, alignItems: 'center', justifyContent: 'center' },
  chipInitial: { fontSize: typeScale.headline.fontSize, fontWeight: '900' },
  chipName: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textVariant, textAlign: 'center', lineHeight: 14 },

  summary: {
    backgroundColor: DS.surfaceLow, borderRadius: radiusScale.lg, padding: 14, gap: 10, marginTop: 4
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryText: { fontSize: typeScale.callout.fontSize, color: DS.textVariant },

  footer: {
    backgroundColor: DS.surfaceLow, padding: 16, paddingBottom: 32,
    alignItems: 'center', gap: 8
  },
  // Primary "Action-Taker" CTA — solid electric blue per the design system.
  startBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 10, backgroundColor: DS.blueDeep, borderRadius: radiusScale.lg,
    paddingVertical: 16, width: '100%'
  },
  startBtnDisabled: { backgroundColor: DS.surfaceHighest },
  startBtnText: { fontSize: typeScale.body.fontSize, fontWeight: '900', color: DS.onBlue, letterSpacing: 1 },
  hintText: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, textAlign: 'center' }
});
