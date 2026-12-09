export interface TurnstileVerifyInput {
  token: string;
  remoteIp?: string | null;
}

export interface TurnstileVerifyResult {
  success: boolean;
  errorCodes?: string[];
}

export interface TurnstileVerifier {
  verify(input: TurnstileVerifyInput): Promise<TurnstileVerifyResult>;
}
