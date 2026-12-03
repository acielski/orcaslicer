import { afterEach, expect, test, vi } from 'vitest'

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { widgets: false } } } }))
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('expo-widgets', () => ({ createWidget: vi.fn(), createLiveActivity: vi.fn() }))
vi.mock('./printers', () => ({ loadPrinters: vi.fn() }))
vi.mock('./queries', () => ({ queryClient: { getQueryCache: vi.fn() } }))
vi.mock('@/widgets/PrintProgress.liveactivity', () => ({ PrintProgressActivity: vi.fn() }))
vi.mock('@/widgets/PrinterStatus.widget', () => ({ PrinterStatusWidget: vi.fn() }))

afterEach(() => vi.clearAllMocks())

test('widget-free iPhone builds do not initialize widgets or subscribe to status', async () => {
  const { createWidget, createLiveActivity } = await import('expo-widgets')
  const { queryClient } = await import('./queries')
  const { startPrinterActivityBridge } = await import('./printerActivity')
  const unsubscribe = startPrinterActivityBridge()
  unsubscribe()
  expect(createWidget).not.toHaveBeenCalled()
  expect(createLiveActivity).not.toHaveBeenCalled()
  expect(queryClient.getQueryCache).not.toHaveBeenCalled()
})
