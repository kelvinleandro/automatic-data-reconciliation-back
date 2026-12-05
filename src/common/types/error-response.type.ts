export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ErrorResponse {
  statusCode: number;
  error: string;
  message: string;
  requestId: string;
  timestamp: string;
  path: string;
  details?: ValidationIssue[];
}
