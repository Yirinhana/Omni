import { useAgentStream } from '@/composables/useAgentStream'
import type { InvokeAgentStreamRequest } from '@/api/llm'
import type { TaskStreamClient } from './types'
import { withEstimatedUsage } from './usageEstimate'

export interface SubagentStreamRequest extends InvokeAgentStreamRequest {
  timeoutMs?: number
  workspace?: string
  transportRetries?: number
}

/** Create one isolated stream client for one task attempt. */
export function createVueSubagentStreamClient(): TaskStreamClient<SubagentStreamRequest> {
  const stream = useAgentStream()
  return {
    async invoke(modelRole, request) {
      const outcome = await stream.invokeStream(modelRole, request, request.timeoutMs, request.workspace, request.transportRetries ?? 1)
      return withEstimatedUsage(request, outcome)
    },
    async cancel() {
      await stream.cancel()
    }
  }
}
