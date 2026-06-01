import * as LocalAuthentication from 'expo-local-authentication';

export class BiometricAuthenticator {
  /**
   * Evaluates native hardware support capabilities.
   */
  async checkBiometricsSupport(): Promise<{ hasHardware: boolean; isEnrolled: boolean }> {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();

    return {
      hasHardware,
      isEnrolled,
    };
  }

  /**
   * Prompts secure operating-system biometrics dialog box (FaceID / TouchID).
   */
  async authenticateUser(promptReason: string = 'Confirm credentials to verify identity'): Promise<boolean> {
    try {
      const { hasHardware, isEnrolled } = await this.checkBiometricsSupport();

      if (!hasHardware || !isEnrolled) {
        console.warn('[Biometric Engine] Hardware features not supported or no credentials enrolled.');
        return false;
      }

      // Query active biometric types available (Face, Fingerprint, Iris)
      const supportedTypes = await LocalAuthentication.supportedAuthenticationTypesAsync();
      console.log('[Biometric Engine] Supported Authentication Types:', supportedTypes);

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: promptReason,
        fallbackLabel: 'Enter Passcode',
        cancelLabel: 'Cancel Check-in',
        disableDeviceFallback: false, // Allows system PIN entry on biometrics failure
      });

      if (result.success) {
        console.log('[Biometric Engine] Authenticated successfully.');
        return true;
      } else {
        console.warn(`[Biometric Engine] Authentication failed: ${result.error}`);
        return false;
      }
    } catch (err) {
      console.error('[Biometric Engine] Critical failure during biometrics verification process:', err);
      return false;
    }
  }
}
