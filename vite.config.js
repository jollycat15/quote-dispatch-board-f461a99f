import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import Components from 'unplugin-vue-components/vite'

// allowedHosts:true: the preview is served through a tunnel host. base comes from the bootstrap (--base), not here.
// hmr:false: the proxy cannot forward websockets, so HMR would only cause a reload loop.
// Safety net: an <NXxx> tag used without an import resolves to a named import from naive-ui. Only real naive-ui
// components are listed, so a misspelt tag stays an error instead of a missing export.
const NAIVE_COMPONENTS = new Set(["NA","NAffix","NAlert","NAnchor","NAnchorLink","NAutoComplete","NAvatar","NAvatarGroup","NBackTop","NBadge","NBlockquote","NBreadcrumb","NBreadcrumbItem","NButton","NButtonGroup","NCalendar","NCard","NCarousel","NCarouselItem","NCascader","NCheckbox","NCheckboxGroup","NCode","NCol","NCollapse","NCollapseItem","NCollapseTransition","NColorPicker","NConfigProvider","NCountdown","NDataTable","NDatePicker","NDescriptions","NDescriptionsItem","NDialog","NDialogProvider","NDivider","NDrawer","NDrawerContent","NDropdown","NDynamicInput","NDynamicTags","NEl","NElement","NEllipsis","NEmpty","NEquation","NFlex","NFloatButton","NFloatButtonGroup","NForm","NFormItem","NFormItemCol","NFormItemGi","NFormItemGridItem","NFormItemRow","NGi","NGlobalStyle","NGradientText","NGrid","NGridItem","NH1","NH2","NH3","NH4","NH5","NH6","NHeatmap","NHighlight","NHr","NIcon","NIconWrapper","NImage","NImageGroup","NImagePreview","NInfiniteScroll","NInput","NInputGroup","NInputGroupLabel","NInputNumber","NInputOtp","NLayout","NLayoutContent","NLayoutFooter","NLayoutHeader","NLayoutSider","NLegacyTransfer","NLi","NList","NListItem","NLoadingBarProvider","NLog","NMarquee","NMention","NMenu","NMessageProvider","NModal","NModalProvider","NNotificationProvider","NNumberAnimation","NOl","NP","NPageHeader","NPagination","NPerformantEllipsis","NPopconfirm","NPopover","NPopselect","NProgress","NQrCode","NRadio","NRadioButton","NRadioGroup","NRate","NResult","NRow","NScrollbar","NSelect","NSkeleton","NSlider","NSpace","NSpin","NSplit","NStatistic","NStep","NSteps","NSwitch","NTab","NTabPane","NTable","NTabs","NTag","NTbody","NTd","NText","NTh","NThead","NThing","NTime","NTimePicker","NTimeline","NTimelineItem","NTooltip","NTr","NTransfer","NTree","NTreeSelect","NUl","NUpload","NUploadDragger","NUploadFileList","NUploadTrigger","NVirtualList","NWatermark"])
const naiveResolver = (name) => (NAIVE_COMPONENTS.has(name) ? { name, from: 'naive-ui' } : undefined)

export default defineConfig({
  plugins: [
    vue(),
    Components({
      dts: false,
      dirs: [],
      resolvers: [naiveResolver]
    })
  ],
  // One Vue runtime: a second copy (a late re-optimisation) breaks slots ("reading 'ce'"). naive-ui and vueuc are
  // pre-bundled up front: a mid-session re-optimise would fire the preview's self-heal reload.
  resolve: { dedupe: ['vue'] },
  optimizeDeps: { include: ['vue', 'naive-ui', 'vueuc'] },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    hmr: false
  }
})
