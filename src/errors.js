export class NoteError extends Error {
  constructor(code, message, details = undefined, httpStatus = undefined) {
    super(message)
    this.name = 'NoteError'
    this.code = code
    if (details !== undefined) this.details = details
    this.httpStatus = httpStatus ?? noteErrorStatus(code)
  }
}

function noteErrorStatus(code) {
  switch (code) {
    case 'invalid_input':
    case 'invalid_path':
    case 'reserved':
      return 400
    case 'not_found':
      return 404
    case 'revision_conflict':
    case 'already_exists':
      return 409
    case 'too_large':
      return 413
    case 'unsupported_attachment':
      return 415
    case 'vault_unavailable':
      return 503
    default:
      return 500
  }
}

export class SyncError extends Error {
  constructor(code, message, details = undefined, httpStatus = 502) {
    super(message)
    this.name = 'SyncError'
    this.code = code
    if (details !== undefined) this.details = details
    this.httpStatus = httpStatus
  }
}

export function errorPayload(error, status = undefined) {
  const code = typeof error?.code === 'string' ? error.code : 'internal_error'
  const payload = {
    code,
    message: error?.message ? String(error.message) : String(error),
  }
  if (error?.details !== undefined) payload.details = error.details
  if (status !== undefined) payload.status = status
  return payload
}
