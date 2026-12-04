// supabase-js wraps non-2xx edge-function responses in a FunctionsHttpError
// whose `context` is the raw Response. Read the function's own { error }
// message so the user sees the real reason, not "Edge Function returned a
// non-2xx status code".
export async function readFunctionError(error: { message: string; context?: unknown }): Promise<string> {
  if (error.context instanceof Response) {
    try {
      const body = await error.context.clone().json() as { error?: unknown }
      if (typeof body.error === 'string' && body.error) return body.error
    } catch { /* not JSON — fall through */ }
  }
  return error.message
}
