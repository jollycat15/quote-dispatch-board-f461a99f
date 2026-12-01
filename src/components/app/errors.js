// The error wording of the building blocks lives in the platform file src/lib/ghl-errors.js (keyed on the server's
// { error } type, never on the HTTP status alone). This file re-exports it so ErrorState and index.js keep working.
export { toUserError, readServerError, readGhlError } from '../../lib/ghl-errors.js'
