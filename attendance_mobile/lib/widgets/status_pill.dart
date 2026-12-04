import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

enum PillKind { success, error, neutral, accent }

class StatusPill extends StatelessWidget {
  const StatusPill(this.label, this.kind, {super.key});

  /// Convenience for Present / Absent statuses.
  factory StatusPill.attendance(String status, {Key? key}) => status == 'present'
      ? StatusPill('Present', PillKind.success, key: key)
      : StatusPill('Absent', PillKind.error, key: key);

  /// Convenience for session state.
  factory StatusPill.session(bool active, {Key? key}) =>
      active ? StatusPill('Active', PillKind.success, key: key) : StatusPill('Ended', PillKind.error, key: key);

  final String label;
  final PillKind kind;

  @override
  Widget build(BuildContext context) {
    final (Color bg, Color fg) = switch (kind) {
      PillKind.success => (AppColors.successContainer, const Color(0xFF047857)),
      PillKind.error => (AppColors.errorContainer, const Color(0xFFB91C1C)),
      PillKind.accent => (AppColors.primarySoft, const Color(0xFF8A6500)),
      PillKind.neutral => (AppColors.surfaceSubtle, AppColors.textSecondary),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: fg, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Text(label, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
