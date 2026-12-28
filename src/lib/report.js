/**
 * A problem report the user reviews and sends. It carries no file name, link or
 * account; error text can quote a file name or path, so only the code goes in.
 */
export function buildFeedbackReport({
  prompt,
  version,
  system = '',
  step = '',
  errorCode = '',
  size = '',
}) {
  const safeCode = /^[A-Z0-9_]+$/.test(errorCode) ? errorCode : 'UNKNOWN'
  const lines = [
    `App: MostBox ${version}`,
    system ? `System: ${system}` : '',
    step ? `Step: ${step}` : '',
    step ? `Error: ${safeCode}` : '',
    size ? `Size: ${size}` : '',
  ].filter(Boolean)

  return {
    subject: `MostBox feedback${step ? `: ${step}` : ''}`,
    body: [prompt, '', '', '---', ...lines].join('\n'),
  }
}
