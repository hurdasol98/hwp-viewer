// The standalone page loads its own modules and the vendor parser as classic scripts.
interface PageGeometry {
  w: number
  h: number
  ml: number
  mr: number
  mt: number
  mb: number
  headerHeight?: number
  footerHeight?: number
  gutter?: number
  binding?: number
  landscape?: boolean
}
interface Window {
  HWPViewer: {
    [module: string]: any
    DocumentModel?: {
      bool(value: unknown): boolean
      breaks(flags: number, pageBreakBefore?: boolean): {
        section: boolean, columnDefinition: boolean, page: boolean, column: boolean
      }
      paper(raw: PageGeometry): PageGeometry
      insets(paper: PageGeometry, pageNumber: number): Pick<PageGeometry, 'mt' | 'mr' | 'mb' | 'ml'>
      appliesToPage(apply: number, pageNumber: number): boolean
    }
  }
  HWPLIB: typeof HWPLIB
  __hxPageTopPx?: number
  __hxBootstrap?: (name: string) => void
}
// The third-party bundle provides these dynamically at runtime.
declare const HWPLIB: any

type ViewerLookup = <K extends keyof ViewerElements>(id: K) => ViewerElements[K]
interface HTMLDivElement {
  _pageInfo?: PageGeometry
}
