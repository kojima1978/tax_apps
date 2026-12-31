import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { parseError } from '@/hooks/use-error-handler'

afterEach(() => vi.unstubAllGlobals())

describe('apiClient のエラー', () => {
  it('通信の失敗は日本語の案内にし、通信エラーとして見分けられる', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = await apiClient('/cases').catch((e: unknown) => e)
    expect(parseError(error)).toMatchObject({ isNetworkError: true, code: 'NETWORK_ERROR' })
    expect((error as Error).message).toContain('サーバーにつながりませんでした')
  })

  it('呼んだ側が止めた通信はそのまま返す', async () => {
    const abort = new DOMException('aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort))
    const controller = new AbortController()
    controller.abort()
    await expect(apiClient('/cases', { signal: controller.signal })).rejects.toBe(abort)
  })

  it('本文に理由が無い失敗は HTTP の番号を出す', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })))
    await expect(apiClient('/cases')).rejects.toThrow('HTTP 502')
  })
})
