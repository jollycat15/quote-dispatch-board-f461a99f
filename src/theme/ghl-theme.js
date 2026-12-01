// The look of every control in this app: Naive UI theme overrides built from src/theme/tokens.json, so Naive
// components render like the CRM's own controls. Mounted once by <AppProviders> (src/components/app/AppProviders.vue).
// Sizes match the live CRM: buttons are 28 / 32 / 32 / 40 px for size tiny / small / medium (default) / large; inputs and
// selects are 28 px at tiny / small / medium and 40 px at large. Colours are literal hex (Naive derives hover colours from them, so CSS variables would not parse).
// Rules Naive cannot express as a theme key live in src/components/app/base.css.
// Only keys that exist in Naive 2.45.3 belong in this file: an unknown key is ignored without a warning.
import tokens from './tokens.json'

const { primary, success, warning, error, gray } = tokens.palettes
const white = tokens.base.white
const { xs: shadowXs, md: shadowMd, lg: shadowLg, outline: shadowOutline, active: shadowActive } = tokens.shadows
const ringPrimary = tokens.shadows.primary
const ringError = `0px 0px 0px 4px ${error[100]}`

const fontFamily = tokens.fontFamily.map((name) => (/\s/.test(name) ? `"${name}"` : name)).join(', ')

// Shared by Select, AutoComplete, TreeSelect and Cascader (Naive has no top-level key for these internals, so each gets them as peers).
const internalSelection = {
  heightTiny: '28px', heightSmall: '28px', heightMedium: '28px', heightLarge: '40px',
  borderRadius: '4px', fontSizeTiny: '14px', fontSizeSmall: '14px', fontSizeMedium: '14px', fontSizeLarge: '16px',
  paddingSingle: '0 36px 0 12px', paddingMultiple: '0 36px 0 8px',
  color: white, colorActive: white, colorDisabled: gray[50], textColor: gray[900], placeholderColor: gray[500], placeholderColorDisabled: gray[400],
  border: `1px solid ${gray[300]}`, borderHover: `1px solid ${primary[300]}`, borderFocus: `1px solid ${primary[300]}`, borderActive: `1px solid ${primary[300]}`,
  boxShadowFocus: `${ringPrimary}, ${shadowActive}`, boxShadowActive: `${ringPrimary}, ${shadowActive}`, boxShadowHover: `${ringPrimary}, ${shadowActive}`,
  arrowColor: gray[500], loadingColor: primary[600],
  borderError: `1px solid ${error[300]}`, borderHoverError: `1px solid ${error[300]}`, borderFocusError: `1px solid ${error[300]}`, borderActiveError: `1px solid ${error[300]}`,
  boxShadowFocusError: `${ringError}, ${shadowActive}`, boxShadowActiveError: `${ringError}, ${shadowActive}`
}
const internalSelectMenu = {
  borderRadius: '4px', color: white,
  optionColorActive: primary[50], optionTextColorActive: gray[700], optionTextColor: gray[700], optionTextColorPressed: gray[700],
  optionCheckColor: primary[700], optionColorPending: gray[100], optionColorActivePending: gray[100],
  groupHeaderTextColor: gray[500], loadingColor: primary[700],
  optionHeightTiny: '24px', optionHeightSmall: '24px', optionHeightMedium: '24px', optionHeightLarge: '28px',
  optionFontSizeTiny: '13px', optionFontSizeSmall: '13px', optionFontSizeMedium: '13px', optionFontSizeLarge: '14px',
  optionPaddingTiny: '4px 8px', optionPaddingSmall: '4px 8px', optionPaddingMedium: '4px 8px', optionPaddingLarge: '4px 8px'
}

/** @type {import('naive-ui').GlobalThemeOverrides} */
export const themeOverrides = {
  common: {
    primaryColor: primary[600], primaryColorHover: primary[800], primaryColorPressed: primary[900], primaryColorSuppl: primary[700],
    infoColor: primary[600], infoColorHover: primary[800], infoColorPressed: primary[900], infoColorSuppl: primary[700],
    successColor: success[600], successColorHover: success[700], successColorPressed: success[800], successColorSuppl: success[700],
    warningColor: warning[600], warningColorHover: warning[700], warningColorPressed: warning[800], warningColorSuppl: warning[700],
    errorColor: error[600], errorColorHover: error[700], errorColorPressed: error[800], errorColorSuppl: error[700],
    textColorBase: gray[900], textColor1: gray[900], textColor2: gray[700], textColor3: gray[500], textColorDisabled: gray[400],
    placeholderColor: gray[500], placeholderColorDisabled: gray[400],
    iconColor: gray[400], iconColorHover: gray[500], iconColorPressed: gray[600], iconColorDisabled: gray[300],
    borderColor: gray[300], dividerColor: gray[200], hoverColor: gray[100],
    closeIconColor: gray[500], closeIconColorHover: gray[700], closeIconColorPressed: gray[800],
    bodyColor: white, cardColor: white, modalColor: white, popoverColor: white, tableColor: white, inputColor: white,
    borderRadius: '8px', borderRadiusSmall: '4px',
    fontFamily,
    fontFamilyMono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '14px', fontSizeMini: '11px', fontSizeTiny: '12px', fontSizeSmall: '13px', fontSizeMedium: '14px', fontSizeLarge: '16px', fontSizeHuge: '18px',
    lineHeight: '1.4286', fontWeight: '400', fontWeightStrong: '600',
    heightTiny: '28px', heightSmall: '32px', heightMedium: '36px', heightLarge: '40px', heightHuge: '44px',
    boxShadow1: shadowXs, boxShadow2: shadowMd, boxShadow3: shadowLg
  },

  // Button. Blue variants of the CRM's secondary / tertiary / ghost buttons are finished in base.css (Naive has one
  // shared `secondary` / `tertiary` / `quaternary` colour, not one per type). Mapping (also in tools/app-design-block.ts):
  //   primary -> type="primary"   | secondary gray -> default   | tertiary gray -> tertiary   | ghost gray -> quaternary
  //   secondary blue -> type="primary" ghost | tertiary blue -> type="primary" secondary | ghost blue -> type="primary" quaternary
  //   text blue -> text type="primary"       | text gray -> text
  Button: {
    heightTiny: '28px', heightSmall: '32px', heightMedium: '32px', heightLarge: '40px',
    borderRadiusTiny: '4px', borderRadiusSmall: '4px', borderRadiusMedium: '4px', borderRadiusLarge: '8px',
    fontSizeTiny: '12px', fontSizeSmall: '13px', fontSizeMedium: '14px', fontSizeLarge: '14px',
    paddingTiny: '4px 8px', paddingSmall: '6px 10px', paddingMedium: '6px 10px', paddingLarge: '10px 16px',
    iconSizeTiny: '16px', iconSizeSmall: '16px', iconSizeMedium: '16px', iconSizeLarge: '20px',
    iconMarginTiny: '6px', iconMarginSmall: '8px', iconMarginMedium: '8px', iconMarginLarge: '8px',
    fontWeight: '600', waveOpacity: '0', rippleDuration: '0s',
    // default type = secondary gray
    color: white, colorHover: gray[50], colorPressed: gray[100], colorFocus: gray[50], colorDisabled: white,
    textColor: gray[600], textColorHover: gray[800], textColorPressed: gray[900], textColorFocus: gray[800], textColorDisabled: gray[300],
    border: `1px solid ${gray[300]}`, borderHover: `1px solid ${gray[300]}`, borderPressed: `1px solid ${gray[300]}`, borderFocus: `1px solid ${gray[300]}`, borderDisabled: `1px solid ${gray[200]}`,
    // primary
    colorPrimary: primary[600], colorHoverPrimary: primary[800], colorPressedPrimary: primary[900], colorFocusPrimary: primary[800], colorDisabledPrimary: primary[200],
    textColorPrimary: white, textColorHoverPrimary: white, textColorPressedPrimary: white, textColorFocusPrimary: white, textColorDisabledPrimary: white,
    borderPrimary: `1px solid ${primary[600]}`, borderHoverPrimary: `1px solid ${primary[800]}`, borderPressedPrimary: `1px solid ${primary[900]}`, borderFocusPrimary: `1px solid ${primary[800]}`, borderDisabledPrimary: `1px solid ${primary[200]}`,
    // tertiary gray and quaternary (ghost) gray
    colorTertiary: gray[50], colorTertiaryHover: gray[100], colorTertiaryPressed: gray[200], textColorTertiary: gray[600],
    colorSecondary: gray[50], colorSecondaryHover: gray[100], colorSecondaryPressed: gray[200],
    colorQuaternary: 'transparent', /* base.css (icon-only / quaternary buttons) relies on this staying transparent */
    colorQuaternaryHover: gray[50], colorQuaternaryPressed: gray[100],
    // ghost (the CRM's blue secondary button when combined with type="primary")
    textColorGhost: gray[600], textColorGhostHover: gray[800], textColorGhostPressed: gray[900], textColorGhostFocus: gray[800], textColorGhostDisabled: gray[300],
    textColorGhostPrimary: primary[700], textColorGhostHoverPrimary: primary[800], textColorGhostPressedPrimary: primary[900], textColorGhostFocusPrimary: primary[800], textColorGhostDisabledPrimary: primary[300],
    // text buttons: gray by default, blue with type="primary"
    textColorText: gray[700], textColorTextHover: gray[800], textColorTextPressed: gray[900], textColorTextFocus: gray[800], textColorTextDisabled: gray[300],
    textColorTextPrimary: primary[700], textColorTextHoverPrimary: primary[800], textColorTextPressedPrimary: primary[900], textColorTextFocusPrimary: primary[800], textColorTextDisabledPrimary: primary[300],
    // error / success / warning (solid)
    colorError: error[600], colorHoverError: error[700], colorPressedError: error[900], colorFocusError: error[700], colorDisabledError: error[200],
    textColorError: white, textColorHoverError: white, textColorPressedError: white, textColorFocusError: white, textColorDisabledError: white,
    borderError: `1px solid ${error[600]}`, borderHoverError: `1px solid ${error[700]}`, borderPressedError: `1px solid ${error[900]}`, borderFocusError: `1px solid ${error[700]}`, borderDisabledError: `1px solid ${error[200]}`,
    colorSuccess: success[600], colorHoverSuccess: success[700], colorPressedSuccess: success[900], colorFocusSuccess: success[700], colorDisabledSuccess: success[200],
    textColorSuccess: white, textColorHoverSuccess: white, textColorPressedSuccess: white, textColorFocusSuccess: white, textColorDisabledSuccess: white,
    borderSuccess: `1px solid ${success[600]}`, borderHoverSuccess: `1px solid ${success[700]}`, borderPressedSuccess: `1px solid ${success[900]}`, borderFocusSuccess: `1px solid ${success[700]}`, borderDisabledSuccess: `1px solid ${success[200]}`,
    colorWarning: warning[600], colorHoverWarning: warning[700], colorPressedWarning: warning[900], colorFocusWarning: warning[700], colorDisabledWarning: warning[200],
    textColorWarning: white, textColorHoverWarning: white, textColorPressedWarning: white, textColorFocusWarning: white, textColorDisabledWarning: white,
    borderWarning: `1px solid ${warning[600]}`, borderHoverWarning: `1px solid ${warning[700]}`, borderPressedWarning: `1px solid ${warning[900]}`, borderFocusWarning: `1px solid ${warning[700]}`, borderDisabledWarning: `1px solid ${warning[200]}`
  },

  // Input: 28px (tiny / small / medium) and 40px (large), 14px text (16px at large). Naive has one corner radius for every size: 4px.
  Input: {
    heightTiny: '28px', heightSmall: '28px', heightMedium: '28px', heightLarge: '40px',
    borderRadius: '4px', fontSizeTiny: '14px', fontSizeSmall: '14px', fontSizeMedium: '14px', fontSizeLarge: '16px',
    paddingTiny: '0 6px', paddingSmall: '0 8px', paddingMedium: '0 8px', paddingLarge: '0 12px',
    color: white, colorFocus: white, colorDisabled: gray[50],
    textColor: gray[900], textColorDisabled: gray[400], placeholderColor: gray[500], placeholderColorDisabled: gray[400],
    border: `1px solid ${gray[300]}`, borderHover: `1px solid ${primary[600]}`, borderFocus: `1px solid ${primary[600]}`, borderDisabled: `1px solid ${gray[300]}`,
    boxShadowFocus: `${ringPrimary}, ${shadowXs}`,
    caretColor: primary[500], loadingColor: primary[600], iconColor: gray[400], iconColorDisabled: gray[300],
    borderWarning: `1px solid ${warning[300]}`, borderHoverWarning: `1px solid ${warning[300]}`, borderFocusWarning: `1px solid ${warning[300]}`,
    borderError: `1px solid ${error[300]}`, borderHoverError: `1px solid ${error[300]}`, borderFocusError: `1px solid ${error[300]}`,
    boxShadowFocusError: `${ringError}, ${shadowXs}`, caretColorError: error[600],
    clearColor: gray[400], clearColorHover: gray[500], clearColorPressed: gray[600]
  },

  // Select: the closed control, then the menu. Menu options are 13px text on an 18px line with 4px 8px padding (26px rows, see base.css for the line height); the 1px gray-300 menu border is in base.css.
  Select: {
    menuBoxShadow: shadowOutline,
    peers: {
      InternalSelection: internalSelection,
      InternalSelectMenu: internalSelectMenu
    }
  },

  AutoComplete: { peers: { InternalSelectMenu: internalSelectMenu } },
  TreeSelect: { peers: { InternalSelection: internalSelection } },
  Cascader: { peers: { InternalSelection: internalSelection, InternalSelectMenu: internalSelectMenu } },

  // Data table (HighRise DataTable defaults): 1px gray-300 frame and gridlines, 4px radius, gray-50 header, gray-100 row hover.
  // The frame, the vertical gridlines and the 35px header are forced in base.css (Naive only draws them with props).
  DataTable: {
    borderColor: gray[300], thColor: gray[50], thColorHover: gray[100], tdColor: white, tdColorHover: gray[100], tdColorStriped: gray[50],
    thTextColor: gray[900], tdTextColor: gray[600], thFontWeight: '600', borderRadius: '4px',
    thPaddingSmall: '8px 12px', thPaddingMedium: '8px 12px', thPaddingLarge: '8px 12px',
    tdPaddingSmall: '8px 12px', tdPaddingMedium: '8px 12px', tdPaddingLarge: '8px 12px',
    fontSizeSmall: '13px', fontSizeMedium: '14px', fontSizeLarge: '14px', lineHeight: '20px',
    thIconColor: gray[900], thIconColorActive: primary[600]
  },

  Tabs: {
    tabFontSizeSmall: '13px', tabFontSizeMedium: '14px', tabFontSizeLarge: '14px', tabFontWeight: '500', tabFontWeightActive: '600',
    tabTextColorLine: gray[600], tabTextColorActiveLine: primary[700], tabTextColorHoverLine: gray[800], tabTextColorDisabledLine: gray[400],
    tabTextColorSegment: gray[600], tabTextColorActiveSegment: gray[900], tabTextColorHoverSegment: gray[800], tabTextColorDisabledSegment: gray[400],
    tabTextColorCard: gray[600], tabTextColorActiveCard: primary[700], tabTextColorHoverCard: gray[800], tabTextColorDisabledCard: gray[400],
    barColor: primary[700], tabBorderColor: gray[200], colorSegment: gray[100], tabColorSegment: white,
    tabPaddingSmallLine: '3px 8px', tabPaddingMediumLine: '6px 8px', tabPaddingLargeLine: '10px 8px',
    tabGapSmallLine: '4px', tabGapMediumLine: '6px', tabGapLargeLine: '8px',
    // Segment tabs share the line paddings (the CRM's own tab spacing); Naive's '6px 0' assumes a full-width rail.
    tabPaddingSmallSegment: '3px 8px', tabPaddingMediumSegment: '6px 8px', tabPaddingLargeSegment: '10px 8px',
    tabGapSmallSegment: '4px', tabGapMediumSegment: '6px', tabGapLargeSegment: '8px'
  },

  // Tag: gray-100 fill without a border, white fill with one (the CRM's "bordered" tag), 4px radius.
  Tag: {
    borderRadius: '4px', heightTiny: '18px', heightSmall: '22px', heightMedium: '22px', heightLarge: '28px',
    fontSizeTiny: '11px', fontSizeSmall: '12px', fontSizeMedium: '12px', fontSizeLarge: '13px', padding: '0 6px', fontWeightStrong: '500',
    color: gray[100], colorBordered: white, textColor: gray[600], border: `1px solid ${gray[300]}`,
    closeIconColor: gray[600], closeIconColorHover: gray[800], closeIconColorPressed: gray[900],
    colorPrimary: primary[50], colorBorderedPrimary: white, borderPrimary: `1px solid ${primary[600]}`, textColorPrimary: primary[700],
    colorInfo: primary[50], colorBorderedInfo: white, borderInfo: `1px solid ${primary[600]}`, textColorInfo: primary[700],
    colorSuccess: success[50], colorBorderedSuccess: white, borderSuccess: `1px solid ${success[600]}`, textColorSuccess: success[700],
    colorWarning: warning[50], colorBorderedWarning: white, borderWarning: `1px solid ${warning[600]}`, textColorWarning: warning[700],
    colorError: error[50], colorBorderedError: white, borderError: `1px solid ${error[600]}`, textColorError: error[700]
  },

  // Alert: tinted 25 fill, 300 border, 12px radius. Icons are the outline icons from icons.js, passed in the #icon slot.
  Alert: {
    borderRadius: '12px', padding: '8px', fontSize: '13px', lineHeight: '17px', titleFontWeight: '500',
    iconSize: '16px', iconMargin: '8px 4px 0 8px', closeSize: '16px', closeIconSize: '12px', closeMargin: '8px 8px 0 4px',
    colorInfo: primary[25], borderInfo: `1px solid ${primary[300]}`, iconColorInfo: primary[600], titleTextColorInfo: primary[700], contentTextColorInfo: primary[700], closeIconColorInfo: gray[600],
    colorSuccess: success[25], borderSuccess: `1px solid ${success[300]}`, iconColorSuccess: success[600], titleTextColorSuccess: success[700], contentTextColorSuccess: success[700], closeIconColorSuccess: gray[600],
    colorWarning: warning[25], borderWarning: `1px solid ${warning[300]}`, iconColorWarning: warning[600], titleTextColorWarning: warning[700], contentTextColorWarning: warning[700], closeIconColorWarning: gray[600],
    colorError: error[25], borderError: `1px solid ${error[300]}`, iconColorError: error[600], titleTextColorError: error[700], contentTextColorError: error[700], closeIconColorError: gray[600]
  },

  // Card (AppSection draws its own card; this is for a bare NCard; modals get their own look below). The 24px close button holds a 20px X.
  Card: {
    borderRadius: '4px', borderColor: gray[300], color: white, titleTextColor: gray[900], textColor: gray[600], titleFontWeight: '600', titleFontSizeMedium: '16px',
    paddingMedium: '16px', boxShadow: shadowXs, closeSize: '24px', closeIconSize: '20px', closeIconColor: gray[500], closeIconColorHover: gray[700]
  },

  // Modal: white card, 8px corners, gray-100 border, 20/24px shadow, 13px gray-500 body text on an 18px line. AppModal draws the header
  // icon; the dark scrim is in base.css.
  Modal: {
    boxShadow: '0px 20px 24px -4px rgba(16,24,40,0.078)', color: white,
    peers: { Card: { borderRadius: '8px', borderColor: gray[100], boxShadow: '0px 20px 24px -4px rgba(16,24,40,0.078)', textColor: gray[500], fontSizeSmall: '13px', fontSizeMedium: '13px', fontSizeLarge: '13px', lineHeight: '18px' } }
  },
  Dialog: {
    borderRadius: '8px', border: `1px solid ${gray[100]}`, color: white, titleTextColor: gray[900], textColor: gray[500], closeIconColor: gray[500],
    padding: '16px', titleFontSize: '15px', titleFontWeight: '600', fontSize: '14px', iconMargin: '0 8px 0 0', iconSize: '32px',
    closeSize: '20px', closeIconSize: '12px', closeMargin: '16px 16px 0 0', contentMargin: '16px 0 16px 0', actionSpace: '8px'
  },

  // Form: 14px / 500 label, red-600 asterisk after the label, 13px gray-600 feedback. Rows sit 8px apart (the form's own gap)
  // instead of Naive's reserved feedback line; a message adds its 4px padding and its own height.
  Form: {
    labelTextColor: gray[900], labelFontWeight: '500', labelFontSizeTopMedium: '14px', labelFontSizeLeftMedium: '14px', labelHeightMedium: '20px',
    feedbackTextColor: gray[600], feedbackTextColorError: error[500], feedbackTextColorWarning: warning[500], feedbackFontSizeMedium: '13px',
    feedbackPadding: '4px 0 0 0', feedbackHeightSmall: '8px', feedbackHeightMedium: '8px', feedbackHeightLarge: '8px',
    labelPaddingVertical: '0 0 4px 0', asteriskColor: error[600]
  },

  Checkbox: {
    sizeMedium: '14px', sizeSmall: '12px', sizeLarge: '16px', borderRadius: '2px', fontSizeMedium: '14px', labelPadding: '0 0 0 6px', textColor: gray[900], textColorDisabled: gray[400],
    border: `1px solid ${gray[400]}`, borderChecked: `1px solid ${primary[600]}`, borderFocus: `1px solid ${primary[300]}`, borderDisabled: `1px solid ${gray[300]}`, borderDisabledChecked: `1px solid ${primary[200]}`,
    color: white, colorChecked: primary[600], colorDisabled: gray[100], colorDisabledChecked: primary[200],
    checkMarkColor: white, checkMarkColorDisabled: white, checkMarkColorDisabledChecked: white, boxShadowFocus: ringPrimary
  },

  // Radio, and the segmented control (NRadioButton: FilterTabs): 32 / 36 / 40 px for small / medium / large.
  Radio: {
    boxShadow: `inset 0 0 0 1px ${gray[400]}`, boxShadowActive: `inset 0 0 0 1px ${primary[600]}`, boxShadowHover: `inset 0 0 0 1px ${primary[600]}`, boxShadowFocus: `inset 0 0 0 1px ${primary[300]}, ${ringPrimary}`,
    boxShadowDisabled: `inset 0 0 0 1px ${gray[300]}`, color: white, colorActive: primary[600], colorDisabled: gray[100], dotColorActive: white, dotColorDisabled: white,
    textColor: gray[900], textColorDisabled: gray[400], labelPadding: '0 0 0 8px', radioSizeSmall: '12px', radioSizeMedium: '14px', radioSizeLarge: '16px', fontSizeSmall: '13px', fontSizeMedium: '14px', fontSizeLarge: '14px',
    buttonColor: white, buttonColorActive: primary[50], buttonTextColor: gray[600], buttonTextColorActive: primary[700], buttonTextColorHover: gray[600],
    buttonBorderColor: gray[200], buttonBorderColorActive: gray[200], buttonBorderColorHover: gray[200], buttonBoxShadow: 'none', buttonBoxShadowHover: 'none', buttonBoxShadowFocus: 'none',
    buttonBorderRadius: '8px', buttonHeightSmall: '32px', buttonHeightMedium: '36px', buttonHeightLarge: '40px'
  },

  // Switch: 44 x 24 rail, 20px handle. The label sits beside it (NSwitch has no label slot; see AppSection / the page templates).
  Switch: {
    railColor: gray[100], railColorActive: primary[600], buttonColor: white, boxShadowFocus: ringPrimary,
    railHeightMedium: '24px', railWidthMedium: '44px', buttonHeightMedium: '20px', buttonWidthMedium: '20px', buttonWidthPressedMedium: '20px',
    railHeightSmall: '20px', railWidthSmall: '36px', buttonHeightSmall: '16px', buttonWidthSmall: '16px', buttonWidthPressedSmall: '16px',
    railBorderRadiusMedium: '12px', railBorderRadiusSmall: '10px', buttonBorderRadiusMedium: '10px', buttonBorderRadiusSmall: '8px',
    opacityDisabled: 0.5, buttonBoxShadow: shadowMd
  },

  // Progress: 6px line (set height on the component), primary-600 fill, gray-100 rail.
  Progress: {
    railColor: gray[100], fillColor: primary[600], fillColorInfo: primary[600], fillColorSuccess: success[600], fillColorWarning: warning[600], fillColorError: error[600],
    iconColor: primary[600], iconColorSuccess: success[600], iconColorError: error[600], iconColorWarning: warning[600], iconColorInfo: primary[600],
    textColorCircle: gray[700], textColorLineInner: white, textColorLineOuter: gray[700], fontSizeCircle: '16px', railHeight: '6px'
  },

  // Skeleton: gray-200 with 4px corners; the CRM's default is the pill shape, which is `round` on the component.
  Skeleton: { color: gray[200], colorEnd: gray[100], borderRadius: '4px' },
  Spin: { color: primary[600], textColor: primary[600] },

  // Pagination (HighRise Pagination): 32px text-style page numbers, only the current page boxed in primary-500. AppPagination
  // adds "Previous" / "Next" (secondary buttons, styled in base.css), the "Rows per page" picker and the range label.
  Pagination: {
    itemSizeMedium: '32px', itemSizeSmall: '28px', itemSizeLarge: '36px', itemBorderRadius: '4px', itemFontSizeSmall: '12px', itemFontSizeMedium: '13px', itemFontSizeLarge: '14px',
    itemTextColor: gray[600], itemTextColorHover: gray[800], itemTextColorPressed: gray[900], itemTextColorActive: gray[900], itemTextColorDisabled: gray[400],
    itemColorHover: gray[100], itemColorPressed: gray[200], itemColorActive: white, itemColorActiveHover: gray[50], itemColorDisabled: 'transparent',
    itemBorder: '1px solid transparent', itemBorderActive: `1px solid ${primary[500]}`, itemBorderDisabled: '1px solid transparent',
    buttonColor: white, buttonColorHover: gray[50], buttonColorPressed: gray[100],
    buttonBorder: `1px solid ${gray[300]}`, buttonBorderHover: `1px solid ${gray[300]}`, buttonBorderPressed: `1px solid ${gray[300]}`,
    buttonIconColor: gray[600], buttonIconColorHover: gray[800], buttonIconColorPressed: gray[900]
  },

  Tooltip: { color: gray[900], textColor: white, borderRadius: '4px', padding: '8px 10px', boxShadow: shadowLg },
  Popover: { color: white, textColor: gray[600], borderRadius: '8px', padding: '8px', boxShadow: shadowOutline, arrowOffset: '10px', fontSize: '13px' },

  DatePicker: {
    panelColor: white, panelBoxShadow: shadowMd, panelBorderRadius: '8px', panelTextColor: gray[600], panelActionDividerColor: gray[100],
    itemColorHover: gray[100], itemColorActive: primary[50], itemColorIncluded: primary[50], itemTextColorDisabled: gray[300], itemTextColorActive: primary[900], itemTextColor: gray[600],
    itemFontSize: '13px', itemBorderRadius: '4px', itemCellHeight: '36px', itemCellWidth: '38px', itemSize: '24px',
    calendarTitleFontSize: '16px', calendarTitleTextColor: gray[800], calendarTitleFontWeight: '600', calendarTitleHeight: '24px', calendarDaysFontSize: '14px', calendarDaysTextColor: gray[800],
    calendarDaysDividerColor: gray[200], calendarDividerColor: gray[200], arrowColor: gray[600], calendarTitleColorHover: gray[100],
    // header row: 28px double-arrow, 28px arrow, title, 28px arrow, 28px double-arrow
    calendarTitleGridTempateColumns: '28px 28px 1fr 28px 28px', calendarTitlePadding: '0px', panelActionPadding: '8px 0px 0px 0px',
    calendarLeftPaddingDate: '8px', calendarLeftPaddingDaterange: '8px', calendarLeftPaddingWeek: '8px'
  },

  // Dropdown: option text gray-700, hover gray-100, 4px radius, no padding and no shadow; the 1px gray-300 border is in base.css.
  // (The menu's shadow and padding belong to the popover peer.)
  Dropdown: {
    color: white, borderRadius: '4px', optionTextColor: gray[700], optionTextColorHover: gray[700], optionTextColorActive: gray[700], optionColorHover: gray[100], optionColorActive: primary[50],
    optionHeightMedium: '36px', fontSizeMedium: '14px', padding: '0', dividerColor: gray[200], groupHeaderTextColor: gray[500], optionIconSizeMedium: '16px', optionOpacityDisabled: 0.5, suffixColor: gray[500], prefixColor: gray[500],
    peers: { Popover: { boxShadow: 'none', borderRadius: '4px', color: white } }
  },

  Empty: { textColor: gray[500], iconColor: gray[400], fontSizeMedium: '13px', iconSizeMedium: '48px', extraTextColor: gray[500] },

  // Drawer: the CRM's drawers use Naive's own drawer look (18px / 500 title, 16 / 24px insets, 3px corners, layered shadow,
  // 18px #666 close icon, rgb(239, 239, 245) header rule; the 30% black scrim is Naive's default) with gray-700 text.
  Drawer: {
    color: white, textColor: gray[700], titleTextColor: gray[900], titleFontSize: '18px', titleFontWeight: '500', lineHeight: '1.6',
    boxShadow: '0 6px 16px -9px rgba(0, 0, 0, .08), 0 9px 28px 0 rgba(0, 0, 0, .05), 0 12px 48px 16px rgba(0, 0, 0, .03)',
    headerPadding: '16px 24px', bodyPadding: '16px 24px', footerPadding: '16px 24px', borderRadius: '3px',
    headerBorderBottom: '1px solid rgb(239, 239, 245)', footerBorderTop: '1px solid rgb(239, 239, 245)',
    closeIconColor: 'rgb(102, 102, 102)', closeIconColorHover: 'rgb(102, 102, 102)', closeIconColorPressed: 'rgb(102, 102, 102)',
    closeSize: '22px', closeIconSize: '18px', closeBorderRadius: '3px'
  },
  Typography: { headerTextColor: gray[900], textColor: gray[600] },

  Avatar: { color: primary[100] },
  Breadcrumb: { itemTextColor: gray[600], itemTextColorHover: gray[800], itemTextColorPressed: gray[900], itemTextColorActive: primary[700], itemColorHover: 'transparent', itemColorPressed: 'transparent', separatorColor: gray[300] },
  Divider: { color: gray[200], textColor: gray[700], fontWeight: '500' },
  Slider: { railColor: gray[100], railColorHover: gray[200], fillColor: primary[600], fillColorHover: primary[700], handleColor: white, handleBoxShadow: `0 0 0 2px ${primary[600]}`, handleBoxShadowHover: `0 0 0 2px ${primary[600]}`, handleBoxShadowActive: ringPrimary, handleBoxShadowFocus: ringPrimary },
  Menu: { color: white, itemColorHover: gray[50], itemColorActive: 'transparent', itemColorActiveHover: gray[50], itemColorActiveCollapsed: primary[50], itemTextColor: gray[700], itemTextColorHover: gray[900], itemTextColorActive: primary[700], itemTextColorActiveHover: primary[700], itemTextColorChildActive: primary[700], itemTextColorChildActiveHover: primary[700], itemIconColor: gray[500], itemIconColorActive: primary[700], arrowColor: gray[500], fontSize: '14px', borderRadius: '6px', groupTextColor: gray[500] },

  // Notification (toasts): AppProviders' ToastHost draws a tinted NAlert inside each one, so the card around it is invisible (no fill,
  // padding or shadow) and the alert's own 12px corners show. Use toast.success(...) rather than useNotification() directly.
  Notification: {
    color: 'transparent', textColor: gray[600], headerTextColor: gray[900], descriptionTextColor: gray[600], headerFontWeight: '600', boxShadow: 'none',
    iconColor: gray[500], iconColorSuccess: success[600], iconColorError: error[600], iconColorWarning: warning[600], iconColorInfo: primary[600],
    borderRadius: '12px', padding: '0', width: '420px', titleFontSize: '14px', descriptionFontSize: '13px'
  },
  Timeline: { lineColor: gray[200], circleBorder: `2px solid ${gray[300]}`, titleTextColor: gray[900], titleFontWeight: '500', contentTextColor: gray[600], metaTextColor: gray[500] },
  Upload: { draggerColor: white, draggerBorder: `1px solid ${gray[200]}`, draggerBorderHover: `1px solid ${primary[300]}` },
  LoadingBar: { colorLoading: primary[600], colorError: error[600], height: '4px' },
  Steps: { indicatorColorProcess: primary[600], indicatorBorderColorProcess: primary[600], indicatorBorderColorFinish: primary[600], indicatorTextColorFinish: primary[600], indicatorBorderColorWait: gray[300], indicatorTextColorWait: gray[500], splitorColorWait: gray[200], splitorColorFinish: primary[600], splitorColorProcess: gray[200], headerTextColorWait: gray[500], headerTextColorProcess: gray[900], headerTextColorFinish: gray[700], descriptionTextColorWait: gray[500], descriptionTextColorProcess: gray[600], descriptionTextColorFinish: gray[500] },
  Carousel: { dotColor: 'rgba(255,255,255,0.7)', dotColorActive: primary[700], dotColorFocus: primary[700], arrowColor: white },
  Statistic: { labelTextColor: gray[700], labelFontSize: '14px', labelFontWeight: '500', valueTextColor: gray[900], valueFontSize: '30px', valueFontWeight: '600' },
  Layout: { color: white, siderColor: white, siderBorderColor: gray[200], textColor: gray[700] },
  TimePicker: { itemTextColorActive: primary[800], itemBorderRadius: '6px', itemTextColor: gray[700], itemColorHover: gray[100], panelColor: white, panelBoxShadow: shadowOutline, borderRadius: '8px' },
  Tree: { nodeColorHover: gray[100], nodeColorActive: primary[50], nodeTextColor: gray[700], arrowColor: gray[500], nodeBorderRadius: '6px' },
  InputNumber: { peers: { Button: { textColorText: gray[600], textColorTextHover: gray[800], textColorTextPressed: gray[900], textColorTextFocus: gray[800], textColorTextDisabled: gray[300] } } }
}

export default themeOverrides
