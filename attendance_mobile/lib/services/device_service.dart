import 'dart:io' show Platform;
import 'dart:math';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Provides a persistent per-install device identifier used for the
/// single-device account binding on the backend.
class DeviceService {
  DeviceService._();

  static const _kDeviceId = 'device_id';
  static String? _cached;

  static Future<String> getDeviceId() async {
    if (_cached != null) return _cached!;
    final prefs = await SharedPreferences.getInstance();
    final stored = prefs.getString(_kDeviceId);
    if (stored != null && stored.isNotEmpty) return _cached = stored;

    String id;
    try {
      final info = DeviceInfoPlugin();
      if (Platform.isAndroid) {
        final a = await info.androidInfo;
        // Build id + model alone is not unique (identical phones share it),
        // so a persisted random UUID is appended to guarantee uniqueness.
        id = 'android-${a.model}-${a.id}-${_uuid()}';
      } else if (Platform.isIOS) {
        final i = await info.iosInfo;
        id = i.identifierForVendor ?? 'ios-${_uuid()}';
      } else {
        id = 'device-${_uuid()}';
      }
    } catch (_) {
      id = 'device-${_uuid()}';
    }
    id = id.replaceAll(RegExp(r'\s+'), '_');
    await prefs.setString(_kDeviceId, id);
    return _cached = id;
  }

  static String _uuid() {
    final r = Random.secure();
    String hex(int n) => List.generate(n, (_) => r.nextInt(16).toRadixString(16)).join();
    return '${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + r.nextInt(4)).toRadixString(16)}${hex(3)}-${hex(12)}';
  }
}
