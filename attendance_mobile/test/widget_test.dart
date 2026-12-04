import 'package:attendance_mobile/theme/app_theme.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('design tokens match the dashboard', () {
    expect(AppColors.background.toARGB32(), 0xFFF8F9FA);
    expect(AppColors.primary.toARGB32(), 0xFFF5B800);
    expect(AppColors.success.toARGB32(), 0xFF10B981);
    expect(AppColors.error.toARGB32(), 0xFFEF4444);
  });
}
