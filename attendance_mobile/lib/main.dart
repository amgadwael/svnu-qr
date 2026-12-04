import 'package:flutter/material.dart';

import 'screens/admin_home_screen.dart';
import 'screens/login_screen.dart';
import 'screens/student_home_screen.dart';
import 'services/api_service.dart';
import 'theme/app_theme.dart';

final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AttendanceApp());
}

class AttendanceApp extends StatelessWidget {
  const AttendanceApp({super.key});

  @override
  Widget build(BuildContext context) {
    // Expired/invalid token on any authenticated call -> back to login.
    ApiService.onUnauthorized = () {
      navigatorKey.currentState?.pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
        (_) => false,
      );
    };

    return MaterialApp(
      title: 'University Attendance',
      debugShowCheckedModeBanner: false,
      navigatorKey: navigatorKey,
      theme: AppTheme.light,
      themeMode: ThemeMode.light,
      home: const _AuthGate(),
    );
  }
}

/// Restores a saved session (token + user) or shows the login screen.
class _AuthGate extends StatelessWidget {
  const _AuthGate();

  Future<Widget> _resolve() async {
    final token = await ApiService.getToken();
    final user = await ApiService.getUser();
    if (token == null || user == null) return const LoginScreen();
    return user['role'] == 'admin' ? const AdminHomeScreen() : const StudentHomeScreen();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Widget>(
      future: _resolve(),
      builder: (context, snap) {
        if (snap.hasData) return snap.data!;
        return const Scaffold(body: Center(child: CircularProgressIndicator()));
      },
    );
  }
}
