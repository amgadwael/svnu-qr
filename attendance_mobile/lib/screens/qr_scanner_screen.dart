import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/helpers.dart';

/// Scans the lecture QR code (`sessionId|timestamp`) and records attendance.
/// Pops with `true` when attendance was recorded.
class QrScannerScreen extends StatefulWidget {
  const QrScannerScreen({super.key});

  @override
  State<QrScannerScreen> createState() => _QrScannerScreenState();
}

class _QrScannerScreenState extends State<QrScannerScreen> {
  final MobileScannerController _controller = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _processing = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _onDetect(BarcodeCapture capture) async {
    if (_processing) return;
    final raw = capture.barcodes.map((b) => b.rawValue).whereType<String>().firstOrNull;
    if (raw == null) return;

    _processing = true;
    await _controller.stop();
    if (!mounted) return;

    final parts = raw.split('|');
    final sessionId = parts.length == 2 ? int.tryParse(parts[0].trim()) : null;
    final qrTimestamp = parts.length == 2 ? int.tryParse(parts[1].trim()) : null;

    if (sessionId == null || qrTimestamp == null) {
      await showInfoDialog(
        context,
        title: 'Invalid QR Code',
        message: 'This is not an attendance QR code. Please scan the code shown by your instructor.',
        error: true,
        buttonText: 'Try Again',
      );
      await _resume();
      return;
    }

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const Center(child: CircularProgressIndicator()),
    );

    String? errorMessage;
    Map<String, dynamic>? result;
    try {
      result = await ApiService.scan(sessionId: sessionId, qrTimestamp: qrTimestamp);
    } on ApiException catch (e) {
      errorMessage = e.message;
    } catch (e) {
      errorMessage = 'Unexpected error: $e';
    }
    if (!mounted) return;
    Navigator.of(context, rootNavigator: true).pop(); // loading dialog

    if (errorMessage == null) {
      final course = result?['course_name'];
      await showInfoDialog(
        context,
        title: 'Attendance Recorded',
        message: course == null ? 'You are marked present.' : 'You are marked present for $course.',
        success: true,
        buttonText: 'Done',
      );
      if (mounted) Navigator.of(context).pop(true);
    } else {
      await showInfoDialog(
        context,
        title: 'Scan Failed',
        message: errorMessage,
        error: true,
        buttonText: 'Try Again',
      );
      await _resume();
    }
  }

  Future<void> _resume() async {
    if (!mounted) return;
    _processing = false;
    await _controller.start();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Scan Lecture QR'),
        actions: [
          IconButton(
            tooltip: 'Toggle flash',
            icon: const Icon(Icons.flash_on_rounded),
            onPressed: () => _controller.toggleTorch(),
          ),
        ],
      ),
      body: Stack(
        children: [
          MobileScanner(
            controller: _controller,
            onDetect: _onDetect,
            errorBuilder: (context, error) => Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Text(
                  error.errorCode == MobileScannerErrorCode.permissionDenied
                      ? 'Camera permission is required to scan the QR code. Please allow camera access in Settings.'
                      : 'Could not start the camera (${error.errorCode.name}).',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: AppColors.textSecondary),
                ),
              ),
            ),
          ),
          Center(
            child: Container(
              width: 250,
              height: 250,
              decoration: BoxDecoration(
                border: Border.all(color: AppColors.primary, width: 4),
                borderRadius: BorderRadius.circular(24),
              ),
            ),
          ),
          Positioned(
            left: 24,
            right: 24,
            bottom: 36,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
              child: const Text(
                'Point the camera at the QR code. It refreshes every second, so scan quickly.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.textSecondary, fontWeight: FontWeight.w600),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
