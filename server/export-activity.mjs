// Only account-owned render results are exposed; credentials and request payloads stay private.
export function exportActivity(jobs, owner) {
  return [...jobs.values()]
    .filter(
      (job) =>
        job.owner === owner &&
        (job.status === 'rendering' ||
          Date.parse(job.created_at || '') > Date.now() - 48 * 60 * 60 * 1000),
    )
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    .slice(0, 30)
    .map((job) => ({
      id: job.id,
      kind: 'export',
      name: job.name || 'Unnamed project',
      format: job.format,
      status: job.status,
      progress:
        job.status === 'complete' ? 100 : Math.max(0, Math.min(100, Number(job.progress) || 0)),
      receivedAt: job.created_at || null,
      error: job.status === 'failed' ? job.error || 'Rendering failed.' : null,
      file: exportFile(jobs, owner, job.id),
    }));
}

export function exportFile(jobs, owner, id) {
  const job = jobs.get(id);
  return job?.owner === owner && job.status === 'complete' ? job.file || null : null;
}
