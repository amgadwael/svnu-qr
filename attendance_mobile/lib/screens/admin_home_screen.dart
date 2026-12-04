import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/helpers.dart';
import '../widgets/status_pill.dart';
import 'admin_session_screen.dart';
import 'login_screen.dart';

class AdminHomeScreen extends StatefulWidget {
  const AdminHomeScreen({super.key});

  @override
  State<AdminHomeScreen> createState() => _AdminHomeScreenState();
}

class _AdminHomeScreenState extends State<AdminHomeScreen> {
  final _course = TextEditingController();
  Map<String, dynamic>? _user;
  List<Map<String, dynamic>> _sessions = [];
  bool _loading = true;
  bool _starting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void dispose() {
    _course.dispose();
    super.dispose();
  }

  Future<void> _init() async {
    final u = await ApiService.getUser();
    if (mounted) setState(() => _user = u);
    await _load();
  }

  Future<void> _load() async {
    try {
      final data = await ApiService.sessions();
      if (!mounted) return;
      setState(() {
        _sessions = data;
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

  Future<void> _openSession(Map<String, dynamic> session) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => AdminSessionScreen(session: session)),
    );
    if (mounted) await _load();
  }

  Future<void> _startSession() async {
    final name = _course.text.trim();
    if (name.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Enter a course name first')));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() => _starting = true);
    try {
      final session = await ApiService.createSession(name);
      _course.clear();
      if (!mounted) return;
      await _openSession(session);
    } on ApiException catch (e) {
      if (mounted) await showInfoDialog(context, title: 'Could Not Start Session', message: e.message, error: true);
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    final name = (_user?['name'] ?? 'Admin').toString();

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.primary,
          onRefresh: _load,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: AppColors.primarySoft,
                    child: Text(name.isEmpty ? 'A' : name[0].toUpperCase(),
                        style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF8A6500), fontSize: 18)),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                        Text('Administrator',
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
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text('Start New Lecture',
                          style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _course,
                        textInputAction: TextInputAction.done,
                        onSubmitted: (_) => _startSession(),
                        decoration: const InputDecoration(
                          labelText: 'Course Name',
                          prefixIcon: Icon(Icons.menu_book_outlined),
                        ),
                      ),
                      const SizedBox(height: 14),
                      ElevatedButton.icon(
                        onPressed: _starting ? null : _startSession,
                        icon: const Icon(Icons.play_arrow_rounded),
                        label: const Text('Start Session'),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Text('Recent Sessions', style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
              const SizedBox(height: 12),
              if (_loading)
                const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
              else if (_error != null)
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(_error!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: AppColors.textSecondary, height: 1.4)),
                )
              else if (_sessions.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('No sessions yet. Start your first lecture above.',
                      textAlign: TextAlign.center, style: TextStyle(color: AppColors.textSecondary)),
                )
              else
                ..._sessions.map(
                  (s) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Card(
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: () => _openSession(s),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text((s['course_name'] ?? '').toString(),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                                    const SizedBox(height: 3),
                                    Text('#${s['id']} · ${formatDateTime(s['created_at'])}',
                                        style: const TextStyle(color: AppColors.textSecondary, fontSize: 12.5)),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 8),
                              StatusPill.session(isActive(s['is_active'])),
                              const Icon(Icons.chevron_right_rounded, color: AppColors.outlineStrong),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
