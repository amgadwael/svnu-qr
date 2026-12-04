import 'package:flutter/material.dart';
import 'package:local_auth/local_auth.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/helpers.dart';
import '../widgets/status_pill.dart';
import 'login_screen.dart';
import 'qr_scanner_screen.dart';

class StudentHomeScreen extends StatefulWidget {
  const StudentHomeScreen({super.key});

  @override
  State<StudentHomeScreen> createState() => _StudentHomeScreenState();
}

class _StudentHomeScreenState extends State<StudentHomeScreen> {
  final _auth = LocalAuthentication();
  Map<String, dynamic>? _user;
  List<Map<String, dynamic>> _history = [];
  bool _loading = true;
  String? _error;
  bool _verifying = false;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final u = await ApiService.getUser();
    if (mounted) setState(() => _user = u);
    await _loadHistory();
  }

  Future<void> _loadHistory() async {
    try {
      final data = await ApiService.myHistory();
      if (!mounted) return;
      setState(() {
        _history = data;
        _error = null;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _logout() async {
    await ApiService.logout();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
      (_) => false,
    );
  }

  Future<bool> _biometricsAvailable() async {
    try {
      final supported = await _auth.isDeviceSupported();
      final canCheck = await _auth.canCheckBiometrics;
      final enrolled = await _auth.getAvailableBiometrics();
      return supported && canCheck && enrolled.isNotEmpty;
    } catch (_) {
      return false;
    }
  }

  Future<void> _verifyAndScan() async {
    if (_verifying) return;
    setState(() => _verifying = true);
    try {
      if (!await _biometricsAvailable()) {
        if (!mounted) return;
        await showInfoDialog(
          context,
          title: 'Biometrics Unavailable',
          message: 'Your device does not support biometric verification. '
              'Please ask your instructor for manual attendance.',
          error: true,
        );
        return;
      }

      bool authenticated = false;
      try {
        authenticated = await _auth.authenticate(
          localizedReason: 'Verify your fingerprint to mark attendance',
          biometricOnly: true,
        );
      } catch (e) {
        if (!mounted) return;
        await showInfoDialog(
          context,
          title: 'Verification Failed',
          message: 'Biometric verification could not be completed. Please try again.',
          error: true,
        );
        return;
      }
      if (!authenticated || !mounted) return;

      final recorded = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => const QrScannerScreen()),
      );
      if (recorded == true) await _loadHistory();
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    final name = (_user?['name'] ?? 'Student').toString();
    final email = (_user?['email'] ?? '').toString();

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.primary,
          onRefresh: _loadHistory,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: AppColors.primarySoft,
                    child: Text(name.isEmpty ? 'S' : name[0].toUpperCase(),
                        style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF8A6500), fontSize: 18)),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Hello, $name 👋',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                        Text(email,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.bodySmall?.copyWith(color: AppColors.textSecondary)),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Logout',
                    onPressed: _logout,
                    icon: const Icon(Icons.logout_rounded, color: AppColors.textSecondary),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        alignment: Alignment.center,
                        padding: const EdgeInsets.symmetric(vertical: 22),
                        decoration: BoxDecoration(
                          color: AppColors.primarySoft,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Icon(Icons.fingerprint_rounded, size: 64, color: Color(0xFF8A6500)),
                      ),
                      const SizedBox(height: 16),
                      Text('Quick Attendance',
                          style: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                      const SizedBox(height: 4),
                      Text('Verify your fingerprint, then scan the lecture QR code shown by your instructor.',
                          style: textTheme.bodyMedium?.copyWith(color: AppColors.textSecondary, height: 1.4)),
                      const SizedBox(height: 18),
                      ElevatedButton.icon(
                        onPressed: _verifying ? null : _verifyAndScan,
                        icon: const Icon(Icons.qr_code_scanner_rounded),
                        label: const Text('Verify Fingerprint & Scan QR'),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Text('My Attendance History',
                  style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
              const SizedBox(height: 12),
              if (_loading)
                const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
              else if (_error != null)
                _Message(icon: Icons.cloud_off_rounded, text: _error!)
              else if (_history.isEmpty)
                const _Message(icon: Icons.event_busy_rounded, text: 'No attendance records yet.')
              else
                ..._history.map(_historyTile),
            ],
          ),
        ),
      ),
    );
  }

  Widget _historyTile(Map<String, dynamic> r) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text((r['course_name'] ?? '').toString(),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                    const SizedBox(height: 3),
                    Text('${formatDateTime(r['timestamp'])} · ${methodLabel(r['method'])}',
                        style: const TextStyle(color: AppColors.textSecondary, fontSize: 12.5)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              StatusPill.attendance((r['status'] ?? '').toString()),
            ],
          ),
        ),
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 28),
        child: Column(
          children: [
            Icon(icon, size: 40, color: AppColors.outlineStrong),
            const SizedBox(height: 8),
            Text(text,
                textAlign: TextAlign.center,
                style: const TextStyle(color: AppColors.textSecondary, height: 1.4)),
          ],
        ),
      );
}
