import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

/// Talks to the Node.js attendance backend. Base URL, JWT and user are
/// persisted in SharedPreferences.
class ApiService {
  ApiService._();

  static const defaultBaseUrl = 'https://svnu-qr-production.up.railway.app';
  static const _kBaseUrl = 'base_url';
  static const _kToken = 'token';
  static const _kUser = 'user';

  /// Called when an authenticated request is rejected with 401.
  static void Function()? onUnauthorized;

  // ───────────── Settings & session storage ─────────────

  static Future<String> getBaseUrl() async {
    final p = await SharedPreferences.getInstance();
    return p.getString(_kBaseUrl) ?? defaultBaseUrl;
  }

  static String normalizeBaseUrl(String input) {
    var url = input.trim();
    if (url.isEmpty) return defaultBaseUrl;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'http://$url';
    }
    while (url.endsWith('/')) {
      url = url.substring(0, url.length - 1);
    }
    return url;
  }

  static Future<void> setBaseUrl(String url) async {
    final p = await SharedPreferences.getInstance();
    await p.setString(_kBaseUrl, normalizeBaseUrl(url));
  }

  static Future<String?> getToken() async {
    final p = await SharedPreferences.getInstance();
    return p.getString(_kToken);
  }

  static Future<Map<String, dynamic>?> getUser() async {
    final p = await SharedPreferences.getInstance();
    final raw = p.getString(_kUser);
    if (raw == null) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<void> saveSession(String token, Map<String, dynamic> user) async {
    final p = await SharedPreferences.getInstance();
    await p.setString(_kToken, token);
    await p.setString(_kUser, jsonEncode(user));
  }

  static Future<void> logout() async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_kToken);
    await p.remove(_kUser);
  }

  // ───────────── HTTP core ─────────────

  static Future<dynamic> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool auth = true,
  }) async {
    final base = await getBaseUrl();
    final token = await getToken();
    final uri = Uri.parse('$base$path');
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      if (auth && token != null) 'Authorization': 'Bearer $token',
    };

    http.Response res;
    try {
      final encoded = body == null ? null : jsonEncode(body);
      const timeout = Duration(seconds: 10);
      switch (method) {
        case 'GET':
          res = await http.get(uri, headers: headers).timeout(timeout);
        case 'PUT':
          res = await http.put(uri, headers: headers, body: encoded).timeout(timeout);
        default:
          res = await http.post(uri, headers: headers, body: encoded).timeout(timeout);
      }
    } catch (_) {
      throw ApiException(
        'Cannot reach the server at $base.\n'
        'Check that the backend is running and your phone is on the same Wi-Fi/Hotspot.',
      );
    }

    dynamic data;
    try {
      data = res.body.isEmpty ? null : jsonDecode(res.body);
    } catch (_) {
      data = null;
    }

    if (res.statusCode >= 200 && res.statusCode < 300) return data;

    final message = (data is Map && data['error'] != null)
        ? data['error'].toString()
        : 'Request failed (${res.statusCode})';
    if (res.statusCode == 401 && auth) {
      await logout();
      onUnauthorized?.call();
    }
    throw ApiException(message, statusCode: res.statusCode);
  }

  static List<Map<String, dynamic>> _list(dynamic data) =>
      (data as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  // ───────────── Auth ─────────────

  static Future<Map<String, dynamic>> login({
    required String email,
    required String password,
    required String deviceId,
  }) async {
    final data = await _request(
      'POST',
      '/api/auth/login',
      auth: false,
      body: {'email': email, 'password': password, 'device_id': deviceId},
    );
    final map = Map<String, dynamic>.from(data as Map);
    final user = Map<String, dynamic>.from(map['user'] as Map);
    await saveSession(map['token'] as String, user);
    return user;
  }

  // ───────────── Student ─────────────

  static Future<List<Map<String, dynamic>>> myHistory() async =>
      _list(await _request('GET', '/api/attendance/my-history'));

  static Future<Map<String, dynamic>> scan({
    required int sessionId,
    required int qrTimestamp,
  }) async {
    final data = await _request(
      'POST',
      '/api/attendance/scan',
      body: {'session_id': sessionId, 'qr_timestamp': qrTimestamp},
    );
    return Map<String, dynamic>.from(data as Map);
  }

  // ───────────── Admin ─────────────

  static Future<List<Map<String, dynamic>>> sessions() async =>
      _list(await _request('GET', '/api/sessions'));

  static Future<Map<String, dynamic>> createSession(String courseName) async {
    final data = await _request('POST', '/api/sessions', body: {'course_name': courseName});
    return Map<String, dynamic>.from(data as Map);
  }

  static Future<Map<String, dynamic>> endSession(int id) async {
    final data = await _request('POST', '/api/sessions/$id/end');
    return Map<String, dynamic>.from(data as Map);
  }

  static Future<List<Map<String, dynamic>>> sessionAttendance(int sessionId) async =>
      _list(await _request('GET', '/api/attendance/session/$sessionId'));

  static Future<void> manualAttendance({
    required int sessionId,
    required String studentEmail,
    required String status,
  }) async {
    await _request(
      'POST',
      '/api/attendance/manual',
      body: {'session_id': sessionId, 'student_email': studentEmail, 'status': status},
    );
  }
}
