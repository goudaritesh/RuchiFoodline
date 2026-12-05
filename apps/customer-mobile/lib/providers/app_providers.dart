import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/api_client.dart';

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient());

class AuthState {
  final Map<String, dynamic>? user;
  final bool loading;
  final String? error;

  const AuthState({this.user, this.loading = false, this.error});

  bool get isLoggedIn => user != null;
}

class AuthNotifier extends StateNotifier<AuthState> {
  final ApiClient _api;
  AuthNotifier(this._api) : super(const AuthState());

  Future<void> login(String email, String password) async {
    state = const AuthState(loading: true);
    try {
      final res = await _api.login(email, password);
      state = AuthState(user: Map<String, dynamic>.from(res['user'] as Map));
    } catch (e) {
      state = AuthState(error: e.toString());
    }
  }

  Future<void> register(String name, String email, String password) async {
    state = const AuthState(loading: true);
    try {
      final res = await _api.register(name, email, password);
      state = AuthState(user: Map<String, dynamic>.from(res['user'] as Map));
    } catch (e) {
      state = AuthState(error: e.toString());
    }
  }

  void logout() {
    _api.setToken(null);
    state = const AuthState();
  }
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref.watch(apiClientProvider));
});

final productsProvider = FutureProvider.family<List<dynamic>, String>((ref, search) async {
  return ref.watch(apiClientProvider).fetchProducts(search: search);
});

final cartProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final auth = ref.watch(authProvider);
  if (!auth.isLoggedIn) return {'items': [], 'subtotal': 0};
  return ref.watch(apiClientProvider).fetchCart();
});

final ordersProvider = FutureProvider<List<dynamic>>((ref) async {
  final auth = ref.watch(authProvider);
  if (!auth.isLoggedIn) return [];
  return ref.watch(apiClientProvider).fetchOrders();
});

final notificationsProvider = FutureProvider<List<dynamic>>((ref) async {
  final auth = ref.watch(authProvider);
  if (!auth.isLoggedIn) return [];
  return ref.watch(apiClientProvider).fetchNotifications();
});
