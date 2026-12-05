import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'providers/app_providers.dart';

Future<void> _initFirebaseSafe() async {
  try {
    await Firebase.initializeApp();
    await FirebaseMessaging.instance.requestPermission();
  } catch (_) {
    // Portfolio runs cleanly without google-services.json; in-app notifications still work.
  }
}

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await _initFirebaseSafe();
  runApp(const ProviderScope(child: RuchiMobileApp()));
}

class RuchiMobileApp extends StatelessWidget {
  const RuchiMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Ruchi Foodline Pantry',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF14532D),
          primary: const Color(0xFF14532D),
          secondary: const Color(0xFFEA580C),
          surface: const Color(0xFFFAF8F4),
        ),
      ),
      home: const RootShell(),
    );
  }
}

class RootShell extends ConsumerStatefulWidget {
  const RootShell({super.key});

  @override
  ConsumerState<RootShell> createState() => _RootShellState();
}

class _RootShellState extends ConsumerState<RootShell> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isLoggedIn) {
      return const AuthScreen();
    }

    const pages = [
      ShopScreen(),
      CartScreen(),
      OrdersScreen(),
      AssistantScreen(),
      NotificationsScreen(),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Ruchi Foodline • Portfolio'),
        backgroundColor: const Color(0xFF14532D),
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Logout',
            onPressed: () => ref.read(authProvider.notifier).logout(),
          ),
        ],
      ),
      body: pages[_tab],
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.storefront), label: 'Shop'),
          NavigationDestination(icon: Icon(Icons.shopping_cart), label: 'Cart'),
          NavigationDestination(icon: Icon(Icons.local_shipping), label: 'Orders'),
          NavigationDestination(icon: Icon(Icons.auto_awesome), label: 'AI'),
          NavigationDestination(icon: Icon(Icons.notifications), label: 'Alerts'),
        ],
      ),
    );
  }
}

class AuthScreen extends ConsumerStatefulWidget {
  const AuthScreen({super.key});

  @override
  ConsumerState<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends ConsumerState<AuthScreen> {
  final _emailCtrl = TextEditingController(text: 'customer@ruchifoodline.demo');
  final _passCtrl = TextEditingController(text: 'Customer@1234');
  final _nameCtrl = TextEditingController();
  bool _isRegister = false;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    return Scaffold(
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Card(
            elevation: 1,
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.eco, size: 48, color: Color(0xFF14532D)),
                  const SizedBox(height: 8),
                  Text(
                    'Ruchi Foodline Pantry',
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: const Color(0xFF14532D),
                        ),
                  ),
                  const Text('Portfolio Customer Mobile App', style: TextStyle(fontSize: 12, color: Colors.grey)),
                  const SizedBox(height: 16),
                  if (_isRegister)
                    TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
                  TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email')),
                  TextField(
                    controller: _passCtrl,
                    obscureText: true,
                    decoration: const InputDecoration(labelText: 'Password'),
                  ),
                  if (auth.error != null) ...[
                    const SizedBox(height: 8),
                    Text(auth.error!, style: const TextStyle(color: Colors.red, fontSize: 12)),
                  ],
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: auth.loading
                          ? null
                          : () {
                              final notifier = ref.read(authProvider.notifier);
                              if (_isRegister) {
                                notifier.register(_nameCtrl.text, _emailCtrl.text, _passCtrl.text);
                              } else {
                                notifier.login(_emailCtrl.text, _passCtrl.text);
                              }
                            },
                      child: Text(auth.loading ? 'Please wait...' : (_isRegister ? 'Create Account' : 'Sign In')),
                    ),
                  ),
                  TextButton(
                    onPressed: () => setState(() => _isRegister = !_isRegister),
                    child: Text(_isRegister ? 'Already have an account? Sign In' : 'New customer? Register'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({super.key});

  @override
  ConsumerState<ShopScreen> createState() => _ShopScreenState();
}

class _ShopScreenState extends ConsumerState<ShopScreen> {
  String _search = '';

  @override
  Widget build(BuildContext context) {
    final productsAsync = ref.watch(productsProvider(_search));
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            decoration: const InputDecoration(
              hintText: 'Search spices, pasta, tea...',
              prefixIcon: Icon(Icons.search),
              border: OutlineInputBorder(),
            ),
            onChanged: (v) => setState(() => _search = v),
          ),
        ),
        Expanded(
          child: productsAsync.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text('Error loading catalog: $e')),
            data: (items) => ListView.builder(
              itemCount: items.length,
              itemBuilder: (_, idx) {
                final p = items[idx] as Map<String, dynamic>;
                final inStock = p['inStock'] == true;
                return Card(
                  margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  child: ListTile(
                    title: Text(p['name'] as String, style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: Text('${p['unitLabel']} • Stock: ${p['availableStock']} • ₹${p['basePrice']}'),
                    trailing: FilledButton(
                      onPressed: inStock
                          ? () async {
                              await ref.read(apiClientProvider).addToCart(p['id'] as String, 1);
                              ref.invalidate(cartProvider);
                              if (context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Added ${p['name']} to cart')),
                                );
                              }
                            }
                          : null,
                      child: const Text('Add'),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      ],
    );
  }
}

class CartScreen extends ConsumerWidget {
  const CartScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cartAsync = ref.watch(cartProvider);
    return cartAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Cart error: $e')),
      data: (cart) {
        final items = List<dynamic>.from(cart['items'] as List? ?? []);
        if (items.isEmpty) return const Center(child: Text('Your cart is empty'));
        return Column(
          children: [
            Expanded(
              child: ListView.builder(
                itemCount: items.length,
                itemBuilder: (_, i) {
                  final item = items[i] as Map<String, dynamic>;
                  final prod = item['product'] as Map<String, dynamic>;
                  return ListTile(
                    title: Text(prod['name'] as String),
                    subtitle: Text('Qty: ${item['quantity']} × ₹${item['unitPrice']}'),
                    trailing: Text('₹${item['lineTotal']}', style: const TextStyle(fontWeight: FontWeight.bold)),
                  );
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () async {
                    final res = await ref.read(apiClientProvider).checkoutAndMockPay(couponCode: 'RUCHI10');
                    ref.invalidate(cartProvider);
                    ref.invalidate(ordersProvider);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('Order ${res['order']['orderNumber']} Confirmed!')),
                      );
                    }
                  },
                  child: Text('Pay ₹${cart['subtotal']} (Sandbox UPI)'),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ordersAsync = ref.watch(ordersProvider);
    return ordersAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Orders error: $e')),
      data: (orders) {
        if (orders.isEmpty) return const Center(child: Text('No orders yet'));
        return ListView.builder(
          itemCount: orders.length,
          itemBuilder: (_, i) {
            final o = orders[i] as Map<String, dynamic>;
            return Card(
              margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: ListTile(
                title: Text(o['orderNumber'] as String, style: const TextStyle(fontWeight: FontWeight.bold)),
                subtitle: Text('Status: ${o['status']} • Payment: ${o['paymentStatus']}'),
                trailing: Text('₹${o['totalAmount']}'),
              ),
            );
          },
        );
      },
    );
  }
}

class AssistantScreen extends ConsumerStatefulWidget {
  const AssistantScreen({super.key});

  @override
  ConsumerState<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends ConsumerState<AssistantScreen> {
  final _ctrl = TextEditingController();
  String _reply = 'Ask me about spices, pasta, or pantry combos!';
  bool _loading = false;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              child: Card(
                child: Padding(padding: const EdgeInsets.all(16), child: Text(_reply)),
              ),
            ),
          ),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _ctrl,
                  decoration: const InputDecoration(hintText: 'Ask AI shopping assistant...'),
                ),
              ),
              IconButton(
                icon: _loading ? const CircularProgressIndicator() : const Icon(Icons.send),
                onPressed: _loading
                    ? null
                    : () async {
                        final q = _ctrl.text.trim();
                        if (q.isEmpty) return;
                        setState(() => _loading = true);
                        try {
                          final res = await ref.read(apiClientProvider).askAssistant(q);
                          setState(() => _reply = res['answer'] as String);
                        } finally {
                          setState(() => _loading = false);
                        }
                      },
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifAsync = ref.watch(notificationsProvider);
    return notifAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Error: $e')),
      data: (list) {
        if (list.isEmpty) return const Center(child: Text('No notifications yet'));
        return ListView.builder(
          itemCount: list.length,
          itemBuilder: (_, i) {
            final n = list[i] as Map<String, dynamic>;
            return ListTile(
              leading: const Icon(Icons.notifications_active, color: Color(0xFF14532D)),
              title: Text(n['title'] as String),
              subtitle: Text(n['body'] as String),
            );
          },
        );
      },
    );
  }
}
