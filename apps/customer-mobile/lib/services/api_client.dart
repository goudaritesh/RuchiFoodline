import 'package:dio/dio.dart';

class ApiClient {
  static const String baseUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'http://10.0.2.2:4000/api',
  );

  final Dio dio;
  String? _accessToken;

  ApiClient({Dio? customDio})
      : dio = customDio ??
            Dio(
              BaseOptions(
                baseUrl: baseUrl,
                connectTimeout: const Duration(seconds: 10),
                receiveTimeout: const Duration(seconds: 15),
                headers: {'Content-Type': 'application/json'},
              ),
            ) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (_accessToken != null && _accessToken!.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $_accessToken';
          }
          handler.next(options);
        },
      ),
    );
  }

  void setToken(String? token) {
    _accessToken = token;
  }

  Future<Map<String, dynamic>> login(String email, String password) async {
    final res = await dio.post('/auth/login', data: {'email': email, 'password': password});
    final data = Map<String, dynamic>.from(res.data as Map);
    _accessToken = data['accessToken'] as String?;
    return data;
  }

  Future<Map<String, dynamic>> register(String fullName, String email, String password) async {
    final res = await dio.post('/auth/register', data: {
      'fullName': fullName,
      'email': email,
      'password': password,
    });
    final data = Map<String, dynamic>.from(res.data as Map);
    _accessToken = data['accessToken'] as String?;
    return data;
  }

  Future<List<dynamic>> fetchProducts({String? search, String? category}) async {
    final res = await dio.get('/products', queryParameters: {
      if (search != null && search.isNotEmpty) 'search': search,
      if (category != null && category.isNotEmpty) 'category': category,
      'limit': 30,
    });
    return List<dynamic>.from((res.data as Map)['items'] as List);
  }

  Future<List<dynamic>> fetchCategories() async {
    final res = await dio.get('/categories');
    return List<dynamic>.from(res.data as List);
  }

  Future<Map<String, dynamic>> fetchCart() async {
    final res = await dio.get('/cart');
    return Map<String, dynamic>.from(res.data as Map);
  }

  Future<Map<String, dynamic>> addToCart(String productId, int quantity) async {
    final res = await dio.post('/cart/items', data: {'productId': productId, 'quantity': quantity});
    return Map<String, dynamic>.from(res.data as Map);
  }

  Future<Map<String, dynamic>> checkoutAndMockPay({String? couponCode}) async {
    final orderRes = await dio.post('/orders', data: {
      if (couponCode != null && couponCode.isNotEmpty) 'couponCode': couponCode,
    });
    final order = Map<String, dynamic>.from(orderRes.data as Map);
    final payCreate = await dio.post('/payments/create', data: {
      'orderId': order['id'],
      'method': 'UPI_SANDBOX',
    });
    final payment = Map<String, dynamic>.from(payCreate.data as Map);
    final verified = await dio.post('/payments/verify', data: {
      'paymentId': payment['id'],
      'simulateSuccess': true,
    });
    return Map<String, dynamic>.from(verified.data as Map);
  }

  Future<List<dynamic>> fetchOrders() async {
    final res = await dio.get('/orders');
    return List<dynamic>.from(res.data as List);
  }

  Future<List<dynamic>> fetchNotifications() async {
    final res = await dio.get('/notifications');
    return List<dynamic>.from(res.data as List);
  }

  Future<void> registerFcmToken(String fcmToken) async {
    await dio.post('/notifications/fcm-token', data: {'fcmToken': fcmToken});
  }

  Future<Map<String, dynamic>> askAssistant(String question) async {
    final res = await dio.post('/ai/chat', data: {
      'question': question,
      'contextMode': 'CUSTOMER_SHOPPING',
    });
    return Map<String, dynamic>.from(res.data as Map);
  }
}
