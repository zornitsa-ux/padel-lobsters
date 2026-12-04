// A status an RPC answered instead of doing the write, in words.
export class RefusalError<S extends string = string> extends Error {
  constructor(
    readonly status: S,
    message: string,
  ) {
    super(message)
    this.name = 'RefusalError'
  }
}

type Messages<S extends string> = Record<S | 'error', string>

/** The status of a `returns table(status …)` RPC's first row. */
export const rpcStatus = (data: unknown): unknown =>
  (Array.isArray(data) ? data[0] : (data as { status?: unknown } | null))?.status

/** The refusal for `status`; an unknown status reads as `error`. */
export function refusal<S extends string>({
  status,
  messages,
}: {
  status: unknown
  messages: Messages<S>
}): RefusalError<S | 'error'> {
  const known = typeof status === 'string' && Object.hasOwn(messages, status)
  const key = (known ? status : 'error') as S | 'error'
  return new RefusalError(key, messages[key])
}
