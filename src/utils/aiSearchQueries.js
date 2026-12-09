/** Build AI Search query text from row/context (power-search API). */

export function buildFailedIdocAiQuery(row) {
  const statusText = String(row?.status_text ?? '').trim();
  if (statusText) return statusText;
  const id = row?.idoc_number ?? '';
  return [
    `Failed SAP IDoc ${id}.`,
    `Status: ${row?.status ?? 'unknown'}.`,
    `Message type: ${row?.message_type ?? 'unknown'}.`,
    `Sender: ${row?.sender ?? 'unknown'}, receiver: ${row?.receiver ?? 'unknown'}.`,
    `Error category: ${row?.error_category ?? 'unknown'}.`,
    'Suggest remediation steps.',
  ].join(' ');
}

export function buildBackgroundJobAiQuery(row) {
  const name = String(row?.JobName ?? row?.jobName ?? '').trim() || 'unknown';
  const raw = row?.JobStatus ?? row?.jobStatus;
  let status = raw != null ? String(raw).trim() : 'unknown';
  if (status.toUpperCase() === 'F' || status.toUpperCase() === 'A') status = 'Failed';
  const runtime =
    row?.RunTimeSeconds ?? row?.runtime ?? row?.duration ?? row?._runtime ?? '';
  return [
    `SAP background job ${name} (job count ${row?.JobCount ?? 'n/a'}).`,
    `Status: ${status}. Runtime: ${runtime} seconds.`,
    `Scheduled by ${row?.ScheduledBy ?? 'unknown'}.`,
    'Suggest remediation or tuning steps.',
  ].join(' ');
}

export function buildSimilarityTicketRowAiQuery(ticket) {
  const desc = String(ticket?.description ?? '').trim();
  return [
    `Historical support ticket ${ticket?.ticket_id ?? 'unknown'}.`,
    `Priority: ${ticket?.priority ?? 'unknown'}.`,
    `Created ${ticket?.date ?? ''} ${ticket?.time ?? ''}.`,
    desc ? `Description: ${desc}.` : '',
    'Suggest similar issues, root causes, and fixes.',
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildSimilarityBotAiQuery(data, userQuery = '') {
  if (data?.sections) {
    const chunks = [];
    if (data.sections.problem_description) chunks.push(data.sections.problem_description);
    if (data.sections.sap_area) chunks.push(`SAP Area: ${data.sections.sap_area}`);
    if (data.sections.cause) chunks.push(`Cause: ${data.sections.cause}`);
    if (data.sections.suggested_solution) {
      chunks.push(`Suggested solution: ${data.sections.suggested_solution}`);
    }
    if (chunks.length) return chunks.join('\n\n');
  }
  const answer = String(data?.answer ?? '').trim();
  if (answer) return answer;
  return String(userQuery ?? '').trim();
}

export function buildLogAiQuery(row) {
  const content = String(row?.content ?? row?.raw ?? '').trim();
  return [
    `SAP Autonomous activity log.`,
    `Module: ${row?.moduleName ?? 'unknown'}, program: ${row?.programName ?? 'unknown'}.`,
    `User: ${row?.user ?? 'unknown'}, type: ${row?.logType ?? 'unknown'}.`,
    content ? `Details: ${content}` : '',
    'Explain likely cause and recommended actions.',
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildSapEntityRowAiQuery(row) {
  if (!row || typeof row !== 'object') return '';
  const salesOrder = row.SalesOrder ?? row.PurchaseOrder;
  const label = row.SalesOrder != null ? 'Sales order' : row.PurchaseOrder != null ? 'Purchase order' : 'SAP record';
  const id = salesOrder ?? row.PurchaseOrder ?? '';
  const amount = row.TotalNetAmount ?? row.totalNetAmount ?? '';
  const currency = row.TransactionCurrency ?? row.DocumentCurrency ?? '';
  const extra = Object.entries(row)
    .filter(([k]) => !['__metadata', 'url_used', 'intent_debug'].includes(k))
    .slice(0, 8)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
  return `${label} ${id}. Amount: ${amount} ${currency}. Context: ${extra}. Suggest next steps.`;
}