import 'dart:async';

import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/helpers.dart';
import '../widgets/status_pill.dart';

class AdminSessionScreen extends StatefulWidget {
  const AdminSessionScreen({super.key, required this.session});

  final Map<String, dynamic> session;

  @override
  State<AdminSessionScreen> createState() => _AdminSessionScreenState();
}

class _AdminSessionScreenState extends State<AdminSessionScreen> {
  late final int _sessionId = widget.session['id'] as int;
  late final String _courseName = (widget.session['course_name'] ?? '').toString();
  late bool _active = isActive(widget.session['is_active']);

  final ValueNotifier<String> _qrPayload = ValueNotifier<String>('');
  Timer? _qrTimer;
  Timer? _refreshTimer;

  List<Map<String, dynamic>> _records = [];
  bool _loading = true;
  String? _error;
  bool _ending = false;
  final Set<String> _toggling = {};

  @override
  void initState() {
    super.initState();
    _refreshQr();
    _loadAttendance();
    _startTimers();
  }

  @override
  void dispose() {
    _stopTimers();
    _qrPayload.dispose();
    super.dispose();
  }

  void _startTimers() {
    if (!_active) return;
    _qrTimer = Timer.periodic(const Duration(seconds: 1), (_) => _refreshQr());
    _refreshTimer = Timer.periodic(const Duration(seconds: 3), (_) => _loadAttendance());
  }

  void _stopTimers() {
    _qrTimer?.cancel();
    _refreshTimer?.cancel();
    _qrTimer = null;
    _refreshTimer = null;
  }

  void _refreshQr() {
    _qrPayload.value = '$_sessionId|${DateTime.now().millisecondsSinceEpoch}';
  }

  Future<void> _loadAttendance() async {
    try {
      final data = await ApiService.sessionAttendance(_sessionId);
      if (!mounted) return;
      setState(() {
        _records = data;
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

  Future<void> _endSession() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('End this session?'),
        content: const Text(
          'Students will no longer be able to scan the QR code.',
          style: TextStyle(color: AppColors.textSecondary),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel', style: TextStyle(color: AppColors.textSecondary)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.error,
              foregroundColor: Colors.white,
              minimumSize: const Size(100, 40),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('End Session'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _ending = true);
    try {
      await ApiService.endSession(_sessionId);
      _stopTimers();
      if (!mounted) return;
      setState(() => _active = false);
      await _loadAttendance();
    } on ApiException catch (e) {
      if (mounted) await showInfoDialog(context, title: 'Could Not End Session', message: e.message, error: true);
    } finally {
      if (mounted) setState(() => _ending = false);
    }
  }

  Future<void> _setStatus(String email, String status) async {
    setState(() => _toggling.add(email));
    try {
      await ApiService.manualAttendance(sessionId: _sessionId, studentEmail: email, status: status);
      await _loadAttendance();
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _toggling.remove(email));
    }
  }

  Future<void> _manualDialog() async {
    final emailCtrl = TextEditingController();
    String status = 'present';
    final result = await showDialog<({String email, String status})>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Manual Attendance'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: emailCtrl,
                keyboardType: TextInputType.emailAddress,
                autocorrect: false,
                decoration: const InputDecoration(
                  labelText: 'Student Email',
                  prefixIcon: Icon(Icons.mail_outline_rounded),
                ),
              ),
              const SizedBox(height: 16),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: 'present', label: Text('Present')),
                  ButtonSegment(value: 'absent', label: Text('Absent')),
                ],
                selected: {status},
                onSelectionChanged: (s) => setLocal(() => status = s.first),
                style: ButtonStyle(
                  backgroundColor: WidgetStateProperty.resolveWith(
                    (states) => states.contains(WidgetState.selected)
                        ? (status == 'present' ? AppColors.successContainer : AppColors.errorContainer)
                        : Colors.white,
                  ),
                  foregroundColor: WidgetStateProperty.resolveWith(
                    (states) => states.contains(WidgetState.selected)
                        ? (status == 'present' ? const Color(0xFF047857) : const Color(0xFFB91C1C))
                        : AppColors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel', style: TextStyle(color: AppColors.textSecondary)),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(minimumSize: const Size(80, 40)),
              onPressed: () {
                final email = emailCtrl.text.trim();
                if (email.isEmpty) return;
                Navigator.pop(ctx, (email: email, status: status));
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    emailCtrl.dispose();
    if (result == null || !mounted) return;

    try {
      await ApiService.manualAttendance(
        sessionId: _sessionId,
        studentEmail: result.email,
        status: result.status,
      );
      await _loadAttendance();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${result.email} marked ${result.status}')));
      }
    } on ApiException catch (e) {
      if (mounted) await showInfoDialog(context, title: 'Could Not Save', message: e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            Flexible(child: Text(_courseName, maxLines: 1, overflow: TextOverflow.ellipsis)),
            const SizedBox(width: 10),
            StatusPill.session(_active),
          ],
        ),
        actions: [
          if (_active)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: OutlinedButton(
                onPressed: _ending ? null : _endSession,
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppColors.error,
                  side: const BorderSide(color: AppColors.error),
                  minimumSize: const Size(0, 38),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                ),
                child: const Text('End Session'),
              ),
            ),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.primary,
        onRefresh: _loadAttendance,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(20),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(22),
                child: Column(
                  children: [
                    if (_active) ...[
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: AppColors.outline),
                        ),
                        child: ValueListenableBuilder<String>(
                          valueListenable: _qrPayload,
                          builder: (_, payload, _) => QrImageView(
                            data: payload,
                            size: 250,
                            gapless: false,
                            backgroundColor: Colors.white,
                            eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Colors.black),
                            dataModuleStyle: const QrDataModuleStyle(
                              dataModuleShape: QrDataModuleShape.square,
                              color: Colors.black,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                        decoration: BoxDecoration(
                          color: AppColors.surfaceSubtle,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.autorenew_rounded, size: 14, color: AppColors.textSecondary),
                            SizedBox(width: 6),
                            Text('Refreshes every 1s',
                                style: TextStyle(
                                    fontSize: 12, color: AppColors.textSecondary, fontWeight: FontWeight.w600)),
                          ],
                        ),
                      ),
                    ] else
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 40),
                        child: Column(
                          children: [
                            Icon(Icons.lock_clock_rounded, size: 56, color: AppColors.outlineStrong),
                            SizedBox(height: 12),
                            Text('Session ended',
                                style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                            SizedBox(height: 4),
                            Text('QR scanning is closed. You can still edit attendance below.',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: AppColors.textSecondary)),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: _manualDialog,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Manual Attendance'),
            ),
            const SizedBox(height: 24),
            Row(
              children: [
                Text('Live Attendance', style: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(width: 8),
                StatusPill('${_records.where((r) => r['status'] == 'present').length} present', PillKind.neutral),
              ],
            ),
            const SizedBox(height: 12),
            if (_loading)
              const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
            else if (_error != null)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text(_error!,
                    textAlign: TextAlign.center, style: const TextStyle(color: AppColors.textSecondary)),
              )
            else if (_records.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Text('No students have checked in yet.',
                    textAlign: TextAlign.center, style: TextStyle(color: AppColors.textSecondary)),
              )
            else
              ..._records.map(_recordTile),
          ],
        ),
      ),
    );
  }

  Widget _recordTile(Map<String, dynamic> r) {
    final email = (r['email'] ?? '').toString();
    final present = r['status'] == 'present';
    final busy = _toggling.contains(email);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text((r['name'] ?? '').toString(),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                    Text(email,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: AppColors.textSecondary, fontSize: 12.5)),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        StatusPill.attendance((r['status'] ?? '').toString()),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(methodLabel(r['method']),
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (busy)
                const Padding(
                  padding: EdgeInsets.all(14),
                  child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5)),
                )
              else
                Tooltip(
                  message: present ? 'Mark absent' : 'Mark present',
                  child: Switch(
                    value: present,
                    onChanged: (v) => _setStatus(email, v ? 'present' : 'absent'),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
