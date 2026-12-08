/**
 * Once an order exists — and especially once it is paid — nothing that goes
 * wrong afterwards may be reported as "not placed" or "payment failed".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  refresh: vi.fn(), getById: vi.fn(), verify: vi.fn(), dropPending: vi.fn(),
}))

vi.mock('@/store/appStore', () => ({
  useAppStore: { getState: () => ({ user: { id: 'u1' }, locations: [], orders: [], refresh: m.refresh }) },
}))
vi.mock('../../services/api', () => ({
  fileService: {
    register: async () => ({ DATA: { fileId: 'f1' } }),
    uploadContent: async () => ({ DATA: { totalPages: 2 } }),
  },
  jobService: { create: async () => ({ DATA: { jobId: 'j1' } }), getById: m.getById },
  paymentService: {
    createOrder: async () => ({ DATA: { orderId: 'o1', keyId: 'k', amount: 4 } }),
    verify: m.verify,
  },
}))
vi.mock('@/services/pendingUploads', () => ({
  putPending: async () => {}, dropPending: m.dropPending, getPending: async () => undefined, flushPending: vi.fn(),
}))
vi.mock('@/lib/adapters', () => ({ jobToOrder: (job: unknown) => job }))

/** Plays the user's side of checkout. */
let play: (c: { pay: () => void; fail: (why: string) => void; close: () => void }) => void

class FakeCheckout {
  private onFailed: (p: unknown) => void = () => {}
  constructor(private options: any) {}
  on(_event: string, handler: (p: unknown) => void) { this.onFailed = handler }
  open() {
    play({
      pay: () => this.options.handler({ razorpay_order_id: 'o1', razorpay_payment_id: 'p1', razorpay_signature: 's' }),
      fail: (description) => this.onFailed({ error: { description } }),
      close: () => this.options.modal.ondismiss(),
    })
  }
}
vi.stubGlobal('window', { Razorpay: FakeCheckout })

const { placeOrder } = await import('./orderService')
const { payOrder } = await import('./billingService')
const input = { file: { size: 1 }, fileName: 'a.pdf', totalDocPages: 2, selectedPages: null, copies: 1 } as any
const offline = () => Object.assign(new Error('bad request'), { response: { status: 400 } })

beforeEach(() => {
  m.refresh.mockReset().mockResolvedValue(undefined)
  m.getById.mockReset().mockResolvedValue({ DATA: { id: 'j1' } })
  m.verify.mockReset().mockResolvedValue({})
  m.dropPending.mockReset().mockResolvedValue(undefined)
  play = (c) => c.pay()
})

describe('placing an order', () => {
  it('places, pays, and keeps no leftover copy to re-send', async () => {
    expect(await placeOrder(input)).toMatchObject({ order: { id: 'j1' }, paymentConfirmed: true, paymentNote: null })
    expect(m.dropPending).toHaveBeenCalledWith('f1')
  })

  it('is still placed and paid when reading it back fails', async () => {
    m.getById.mockRejectedValue(offline())
    m.refresh.mockRejectedValue(offline())
    expect(await placeOrder(input)).toMatchObject({ order: null, paymentConfirmed: true })
  })

  it('counts a second attempt in the same checkout window', async () => {
    play = (c) => { c.fail('Declined'); setTimeout(c.pay, 5) }
    expect((await placeOrder(input)).paymentConfirmed).toBe(true)
  })

  it('explains the decline when the user gives up after one', async () => {
    play = (c) => { c.fail('Declined'); c.close() }
    expect(await placeOrder(input)).toMatchObject({ paymentConfirmed: false, paymentNote: 'Declined' })
  })

  it('keeps the order when checkout is closed', async () => {
    play = (c) => c.close()
    const placed = await placeOrder(input)
    expect(placed).toMatchObject({ order: { id: 'j1' }, paymentConfirmed: false })
    expect(placed.paymentNote).toContain('cancelled')
  })

  it('says not to pay again when the money moved but verification failed', async () => {
    m.verify.mockRejectedValue(new Error('x'))
    play = (c) => { c.pay(); c.close() }
    expect((await placeOrder(input)).paymentNote).not.toContain('cancelled')
  })
})

it('paying later succeeds even when the order list cannot be reloaded', async () => {
  m.refresh.mockRejectedValue(offline())
  expect(await payOrder({ jobId: 'j1', fileId: null } as any)).toEqual({ amountPaid: 4, note: null })
})
