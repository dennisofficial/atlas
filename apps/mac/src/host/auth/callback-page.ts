import { ECallbackOutcome } from './auth-service'

const page = (args: { message: string; status: number }): Response =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Atlas</title><body style="font-family:system-ui;text-align:center;margin-top:20vh"><p>${args.message}</p></body>`,
    {
      status: args.status,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    },
  )

export const callbackResponse = (outcome: ECallbackOutcome): Response =>
  outcome === ECallbackOutcome.SignedIn
    ? page({ message: 'Done. You can close this tab.', status: 200 })
    : page({
        message: 'Sign-in could not be completed. Return to Atlas and try again.',
        status: 400,
      })
