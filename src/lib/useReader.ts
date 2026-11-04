import { useMemo } from 'react'
import { publicReader, socketReader, type Reader } from './reads'
import { useSession } from './session'

/**
 * useReader is the signed-in socket reader, the public reader when signed
 * out, or null while the session is still being restored (so a signed-in
 * player never sees the signed-out view flash).
 */
export function useReader(): Reader | null {
  const { me, loading, gateway } = useSession()
  return useMemo(() => {
    if (loading) return null
    if (!me) return publicReader
    return gateway ? socketReader(gateway) : null
  }, [loading, me, gateway])
}
