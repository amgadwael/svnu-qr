import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Backend timestamps are UTC "YYYY-MM-DD HH:MM:SS" (SQLite CURRENT_TIMESTAMP).
DateTime? parseServerTime(dynamic raw) {
  if (raw == null) return null;
  final s = raw.toString().replaceFirst(' ', 'T');
  return DateTime.tryParse(s.endsWith('Z') ? s : '${s}Z')?.toLocal();
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String formatDateTime(dynamic raw) {
  final d = parseServerTime(raw);
  if (d == null) return '–';
  final hh = d.hour.toString().padLeft(2, '0');
  final mm = d.minute.toString().padLeft(2, '0');
  return '${_months[d.month - 1]} ${d.day}, ${d.year} · $hh:$mm';
}

String methodLabel(dynamic method) => method == 'qr_biometric' ? 'QR + Biometric' : 'Manual';

bool isActive(dynamic v) => v == 1 || v == true;

Future<void> showInfoDialog(
  BuildContext context, {
  required String title,
  required String message,
  bool success = false,
  bool error = false,
  String buttonText = 'OK',
}) {
  final Color? tint = success ? AppColors.success : (error ? AppColors.error : null);
  final IconData? icon = success ? Icons.check_circle_rounded : (error ? Icons.error_rounded : null);
  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      icon: icon == null ? null : Icon(icon, color: tint, size: 48),
      title: Text(title, textAlign: icon == null ? TextAlign.start : TextAlign.center),
      content: Text(
        message,
        textAlign: icon == null ? TextAlign.start : TextAlign.center,
        style: const TextStyle(color: AppColors.textSecondary, height: 1.4),
      ),
      actionsAlignment: MainAxisAlignment.center,
      actions: [
        ElevatedButton(
          style: ElevatedButton.styleFrom(minimumSize: const Size(120, 44)),
          onPressed: () => Navigator.pop(ctx),
          child: Text(buttonText),
        ),
      ],
    ),
  );
}
