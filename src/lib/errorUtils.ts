/**
 * Security utility to prevent database error message leakage to users.
 * Maps internal database errors to user-friendly messages.
 */

export const getPublicErrorMessage = (error: unknown): string => {
  const raw = typeof error === "object" && error && "message" in error && typeof error.message === "string"
    ? error.message : "";
  const message = raw.toLowerCase();
  
  // Map specific database errors to user-friendly messages
  if (message.includes('duplicate') || message.includes('unique')) {
    return 'This information is already in use';
  }
  if (message.includes('foreign key') || message.includes('does not exist')) {
    return 'Invalid request. Please try again';
  }
  if (message.includes('row-level security') || message.includes('permission denied')) {
    return 'You do not have permission to perform this action';
  }
  if (message.includes('invalid input syntax')) {
    return 'Invalid data provided';
  }
  if (message.includes('violates check constraint') || message.includes('must be between')) {
    return 'Please check your input values and try again';
  }
  if (message.includes('restricted to female')) {
    return 'This ride is restricted to female drivers';
  }
  if (message.includes('phone') && (message.includes('format') || message.includes('invalid'))) {
    return 'Please enter a valid phone number (e.g., 03XX-XXXXXXX)';
  }
  if (message.includes('full name') && (message.includes('required') || message.includes('invalid'))) {
    return 'Please enter a valid full name (2-100 characters)';
  }
  if (message.includes('invalid login credentials')) {
    return 'Check your email and password and try again.';
  }
  if (message.includes('invalid email') || message.includes('email')) {
    return 'Please enter a valid email address';
  }
  if (message.includes('password')) {
    return 'Invalid password. Please check and try again';
  }
  if (message.includes('network') || message.includes('timeout') || message.includes('connection')) {
    return 'Connection error. Please check your internet and try again';
  }
  if (message.includes('already taken') || message.includes('just taken')) {
    return 'This ride was just taken by another driver';
  }
  if (message.includes('not found')) {
    return 'The requested item could not be found';
  }
  if (message.includes('not active') || message.includes('not authorized')) {
    return 'This action is not available';
  }
  
  // Default generic message - never expose internal details
  return 'An error occurred. Please try again later';
};
