import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// An answer from the server that was not OK, with its message and the field it is about.
class ApiError implements Exception {
  ApiError(this.status, this.message, [this.details = const {}]);
  final int status;
  final String message;
  final Map<String, dynamic> details;
  String? get field => details['field'] as String?;
  @override
  String toString() => message;
}

/// Talks to the Manna ERP API (the same one the web /floor app uses).
class Api {
  Api._();
  static final Api instance = Api._();

  static const _kServer = 'server';
  static const _kToken = 'token';
  static const _kName = 'workerName';

  String server = '';
  String? token;
  String workerName = '';
  Map<String, dynamic>? user;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    server = p.getString(_kServer) ?? '';
    token = p.getString(_kToken);
    workerName = p.getString(_kName) ?? '';
  }

  Future<void> setServer(String url) async {
    var u = url.trim();
    if (u.isNotEmpty && !u.startsWith('http')) u = 'http://$u';
    while (u.endsWith('/')) {
      u = u.substring(0, u.length - 1);
    }
    server = u;
    (await SharedPreferences.getInstance()).setString(_kServer, u);
  }

  Future<void> setWorkerName(String name) async {
    workerName = name.trim();
    final p = await SharedPreferences.getInstance();
    if (workerName.isEmpty) {
      await p.remove(_kName);
    } else {
      await p.setString(_kName, workerName);
    }
  }

  Future<void> _setToken(String? t) async {
    token = t;
    final p = await SharedPreferences.getInstance();
    if (t == null) {
      await p.remove(_kToken);
    } else {
      await p.setString(_kToken, t);
    }
  }

  Future<void> signIn(String username, String password) async {
    final res = await post('/auth/login', {'username': username, 'password': password}, auth: false);
    await _setToken(res['token'] as String?);
    user = res['user'] as Map<String, dynamic>?;
  }

  Future<void> signOut() => _setToken(null);

  Future<Map<String, dynamic>> get(String path) => _send('GET', path, null);
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body, {bool auth = true}) => _send('POST', path, body, auth: auth);
  Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) => _send('PUT', path, body);

  /// Called when the server says the sign-in has ended.
  void Function()? onSignedOut;

  Future<Map<String, dynamic>> _send(String method, String path, Map<String, dynamic>? body, {bool auth = true}) async {
    if (server.isEmpty) throw ApiError(0, 'Set the server address first.');
    final uri = Uri.parse('$server/api$path');
    final headers = <String, String>{
      if (body != null) 'Content-Type': 'application/json',
      if (auth && token != null) 'Authorization': 'Bearer $token',
    };
    http.Response res;
    try {
      final req = http.Request(method, uri)..headers.addAll(headers);
      if (body != null) req.body = jsonEncode(body);
      res = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 20)));
    } catch (_) {
      throw ApiError(0, 'Could not reach the server. Check the Wi-Fi and try again. Nothing was saved.');
    }
    Map<String, dynamic> json = {};
    try {
      final d = jsonDecode(res.body);
      if (d is Map<String, dynamic>) json = d;
    } catch (_) {}
    if (res.statusCode >= 200 && res.statusCode < 300) return json;
    if (res.statusCode == 401 && !path.startsWith('/auth/login')) {
      await _setToken(null);
      onSignedOut?.call();
    }
    throw ApiError(
      res.statusCode,
      (json['error'] as String?) ?? (res.statusCode >= 500 ? 'The server could not answer. Try again.' : 'Request failed (${res.statusCode})'),
      (json['details'] as Map<String, dynamic>?) ?? const {},
    );
  }
}
