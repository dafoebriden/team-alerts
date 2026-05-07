export interface SendResult {
  success: boolean;
  statusCode: number | null;
  responseText: string;
  errorMessage?: string | null;
}
