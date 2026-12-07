export interface FeedbackSubmission {
  message: string;
  submissionId: string;
}

export type FeedbackSender = (submission: FeedbackSubmission) => Promise<void>;

export function createFeedbackSender(apiKey: string | undefined): FeedbackSender | undefined {
  if (!apiKey) return undefined;

  return async ({ message, submissionId }) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': `fanpit-feedback/${submissionId}`,
      },
      body: JSON.stringify({
        from: 'fanPit <fanpit@feedback.denelbjohn.in>',
        to: ['denelbjohn18@gmail.com'],
        subject: 'New fanPit feedback',
        text: message,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error('Resend did not accept the feedback email.');
  };
}
