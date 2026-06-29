import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useParams,
  useNavigate,
} from 'react-router-dom'
import {
  BadgeDollarSign,
  Boxes,
  ChartNoAxesCombined,
  CreditCard,
  Landmark,
  LogOut,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Tag,
  Trash2,
  UserPlus,
  Users,
  WalletCards,
  X,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import './App.css'
import {
  fallbackCategories,
  fallbackCustomers,
  fallbackExpenseCategories,
  fallbackProducts,
  fallbackSales,
} from './data/fallback'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type {
  AppSettings,
  CartLine,
  Category,
  Customer,
  DailySummary,
  Expense,
  ExpenseCategory,
  MonthlySummary,
  PaymentMethod,
  Product,
  Role,
  Sale,
  SaleItem,
  Staff,
  StockMovement,
} from './types'

const money = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  maximumFractionDigits: 0,
})

const role: Role = 'owner'
const demoStaff: Staff = {
  id: 'demo-user',
  full_name: 'Demo owner',
  role,
  active: true,
}

function formatMoney(value: number) {
  return money.format(value || 0)
}

function canManage(currentRole: Role) {
  return currentRole === 'owner' || currentRole === 'admin'
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

function AppShell() {
  const [staff, setStaff] = useState<Staff | null>(demoStaff)
  const [loadingSession, setLoadingSession] = useState(isSupabaseConfigured)

  useEffect(() => {
    const client = supabase
    if (!client) {
      setLoadingSession(false)
      return
    }

    client.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        setStaff(null)
        setLoadingSession(false)
        return
      }

      const { data: staffRow } = await client
        .from('staff')
        .select('*')
        .eq('id', data.user.id)
        .maybeSingle()

      setStaff(staffRow)
      setLoadingSession(false)
    })
  }, [])

  if (loadingSession) {
    return <FullPageMessage title="Opening shop register" body="Checking your Supabase session." />
  }

  if (!staff) {
    return <LoginPage onDemo={() => setStaff(demoStaff)} />
  }

  return (
    <div className="app-frame">
      <Sidebar
        staff={staff}
        onSignOut={async () => {
          await supabase?.auth.signOut()
          setStaff(null)
        }}
      />
      <main className="workspace">
        {!isSupabaseConfigured && <SetupBanner />}
        <Routes>
          <Route path="/" element={<Navigate to="/pos" replace />} />
          <Route path="/login" element={<Navigate to="/pos" replace />} />
          <Route path="/pos" element={<PosPage staff={staff} />} />
          <Route path="/products" element={<ProductsPage staff={staff} />} />
          <Route path="/stock" element={<StockPage staff={staff} />} />
          <Route path="/sales" element={<SalesPage staff={staff} />} />
          <Route path="/sales/:id" element={<SaleDetailPage staff={staff} />} />
          <Route path="/pos/receipt/:id" element={<SaleDetailPage staff={staff} receiptMode />} />
          <Route path="/customers" element={<CustomersPage staff={staff} />} />
          <Route path="/expenses" element={<ExpensesPage staff={staff} />} />
          <Route path="/dashboard" element={<DashboardPage staff={staff} />} />
          <Route path="/staff" element={<StaffPage staff={staff} />} />
          <Route path="/settings" element={<SettingsPage staff={staff} />} />
          <Route path="*" element={<Navigate to="/pos" replace />} />
        </Routes>
      </main>
    </div>
  )
}

function Sidebar({ staff, onSignOut }: { staff: Staff; onSignOut: () => void }) {
  const admin = canManage(staff.role)
  const links = [
    { to: '/pos', label: 'POS', icon: ShoppingCart, show: true },
    { to: '/sales', label: 'Sales', icon: ReceiptText, show: true },
    { to: '/customers', label: 'Customers', icon: Users, show: true },
    { to: '/products', label: 'Products', icon: Boxes, show: admin },
    { to: '/stock', label: 'Stock', icon: PackagePlus, show: admin },
    { to: '/expenses', label: 'Expenses', icon: WalletCards, show: admin },
    { to: '/dashboard', label: 'Dashboard', icon: ChartNoAxesCombined, show: admin },
    { to: '/staff', label: 'Staff', icon: ShieldCheck, show: staff.role === 'owner' },
    { to: '/settings', label: 'Settings', icon: Settings, show: admin },
  ]

  return (
    <aside className="sidebar">
      <div className="brand">
        <BadgeDollarSign size={28} />
        <div>
          <strong>Elshadai Hardware</strong>
          <span>Musembe POS</span>
        </div>
      </div>
      <nav>
        {links
          .filter((item) => item.show)
          .map((item) => (
            <NavLink key={item.to} to={item.to}>
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
      </nav>
      <div className="user-card">
        <div>
          <strong>{staff.full_name}</strong>
          <span>{staff.role}</span>
        </div>
        <button className="icon-button" type="button" onClick={onSignOut} title="Sign out">
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  )
}

function SetupBanner() {
  return (
    <div className="setup-banner">
      <strong>Demo mode.</strong> Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env`,
      then run `supabase/01_schema.sql` and `supabase/02_seed_data.sql` in Supabase.
    </div>
  )
}

function LoginPage({ onDemo }: { onDemo: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  async function signIn() {
    if (!supabase) {
      onDemo()
      return
    }

    setSaving(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setSaving(false)

    if (error) {
      setNotice(error.message)
      return
    }

    window.location.href = '/pos'
  }

  return (
    <div className="full-page">
      <div className="message-panel login-panel">
        <h1>Elshadai Hardware POS</h1>
        <p>Sign in with a Supabase staff account.</p>
        <label>
          Email
          <input value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {notice && <p className="notice">{notice}</p>}
        <button type="button" onClick={signIn} disabled={saving}>
          {saving ? 'Signing in...' : 'Sign in'}
        </button>
        {!isSupabaseConfigured && (
          <button className="secondary-action" type="button" onClick={onDemo}>
            Open demo workspace
          </button>
        )}
      </div>
    </div>
  )
}

function FullPageMessage({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="full-page">
      <div className="message-panel">
        <h1>{title}</h1>
        <p>{body}</p>
        {action}
      </div>
    </div>
  )
}

function useProducts() {
  const [products, setProducts] = useState<Product[]>(fallbackProducts)
  const [loading, setLoading] = useState(false)

  async function load() {
    if (!supabase) return
    setLoading(true)
    const { data, error } = await supabase
      .from('products')
      .select('*, categories(name)')
      .eq('active', true)
      .order('name')

    if (!error && data) setProducts(data as Product[])
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  return { products, loading, reload: load }
}

function useCategories() {
  const [categories, setCategories] = useState<Category[]>(fallbackCategories)

  async function load() {
    if (!supabase) return
    const { data } = await supabase.from('categories').select('*').order('name')
    if (data) setCategories(data)
  }

  useEffect(() => {
    load()
  }, [])

  return { categories, reload: load }
}

function useCustomers() {
  const [customers, setCustomers] = useState<Customer[]>(fallbackCustomers)

  async function load() {
    if (!supabase) return
    const [{ data: customerRows }, { data: balanceRows }] = await Promise.all([
      supabase.from('customers').select('*').order('name'),
      supabase.from('v_customer_balances').select('*'),
    ])

    if (customerRows) {
      const balances = new Map(
        (balanceRows ?? []).map((row) => [row.customer_id, Number(row.balance_owed)]),
      )
      setCustomers(customerRows.map((customer) => ({
        ...customer,
        balance_owed: balances.get(customer.id) ?? 0,
      })))
    }
  }

  useEffect(() => {
    load()
  }, [])

  return { customers, reload: load }
}

function useExpenseCategories() {
  const [categories, setCategories] = useState<ExpenseCategory[]>(fallbackExpenseCategories)

  async function load() {
    if (!supabase) return
    const { data } = await supabase.from('expense_categories').select('*').order('name')
    if (data) setCategories(data)
  }

  useEffect(() => {
    load()
  }, [])

  return { categories, reload: load }
}

function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>({
    id: true,
    low_stock_threshold: 5,
    currency: 'KES',
    updated_at: new Date().toISOString(),
  })

  async function load() {
    if (!supabase) return
    const { data } = await supabase.from('app_settings').select('*').maybeSingle()
    if (data) setSettings(data as AppSettings)
  }

  useEffect(() => {
    load()
  }, [])

  return { settings, setSettings, reload: load }
}

function PosPage({ staff }: { staff: Staff }) {
  const { products, loading } = useProducts()
  const { categories } = useCategories()
  const { customers, reload: reloadCustomers } = useCustomers()
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low'>('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount')
  const [discountInput, setDiscountInput] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [customerId, setCustomerId] = useState('')
  const [quickCustomerName, setQuickCustomerName] = useState('')
  const [quickCustomerPhone, setQuickCustomerPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const navigate = useNavigate()

  const filteredProducts = useMemo(() => {
    const normalized = query.toLowerCase().trim()
    return products.filter((product) => {
      const matchesSearch = !normalized || `${product.name} ${product.sku} ${product.legacy_code ?? ''}`
        .toLowerCase()
        .includes(normalized)
      const matchesCategory = !categoryId || product.category_id === categoryId
      const matchesStock =
        stockFilter === 'all' ||
        (stockFilter === 'available' && product.quantity_on_hand > 0) ||
        (stockFilter === 'low' && product.quantity_on_hand <= 5)
      return matchesSearch && matchesCategory && matchesStock
    })
  }, [products, query, categoryId, stockFilter])

  const subtotal = cart.reduce((sum, line) => sum + line.product.selling_price * line.quantity, 0)
  const discountAmount =
    discountMode === 'percent'
      ? Math.min(subtotal, subtotal * (discountInput / 100))
      : Math.min(subtotal, discountInput)
  const total = Math.max(0, subtotal - discountAmount)
  const totalCost = cart.reduce((sum, line) => sum + line.product.buying_price * line.quantity, 0)
  const hasStockIssue = cart.some((line) => line.quantity > line.product.quantity_on_hand)
  const cartQuantity = cart.reduce((sum, line) => sum + line.quantity, 0)
  const lowStockCount = products.filter((product) => product.quantity_on_hand <= 5).length
  const selectedCustomer = customers.find((customer) => customer.id === customerId)
  const paymentOptions: Array<{
    value: PaymentMethod
    label: string
    icon: typeof CreditCard
  }> = [
    { value: 'cash', label: 'Cash', icon: BadgeDollarSign },
    { value: 'mpesa', label: 'M-Pesa', icon: Smartphone },
    { value: 'bank_card', label: 'Bank/Card', icon: Landmark },
    { value: 'credit', label: 'Credit', icon: WalletCards },
  ]

  function addProduct(product: Product) {
    setNotice('')
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id)
      if (existing) {
        return current.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: Math.min(product.quantity_on_hand, line.quantity + 1) }
            : line,
        )
      }
      return [...current, { product, quantity: 1 }]
    })
  }

  function updateQty(productId: string, quantity: number) {
    if (quantity <= 0) {
      setCart((current) => current.filter((line) => line.product.id !== productId))
      return
    }
    setCart((current) =>
      current.map((line) =>
        line.product.id === productId
          ? { ...line, quantity: Math.min(line.product.quantity_on_hand, quantity) }
          : line,
      ),
    )
  }

  function clearCart() {
    setCart([])
    setDiscountInput(0)
    setCustomerId('')
    setNotice('')
  }

  async function completeSale() {
    if (!cart.length) {
      setNotice('Add at least one product before checkout.')
      return
    }
    if (hasStockIssue) {
      setNotice('One or more cart lines exceed available stock.')
      return
    }
    if (paymentMethod === 'credit' && !customerId) {
      setNotice('Choose a customer for credit sales.')
      return
    }

    setSaving(true)
    if (!supabase) {
      const saleNumber = `DEMO-${String(Date.now()).slice(-6)}`
      setNotice(`Demo sale ${saleNumber} completed for ${formatMoney(total)}.`)
      setCart([])
      setSaving(false)
      return
    }

    const payload = cart.map((line) => ({
      product_id: line.product.id,
      quantity: line.quantity,
    }))

    const { data, error } = await supabase.rpc('create_sale', {
      p_cashier_id: staff.id,
      p_customer_id: paymentMethod === 'credit' ? customerId : null,
      p_payment_method: paymentMethod,
      p_discount_amount: discountAmount,
      p_items: payload,
    })

    setSaving(false)
    if (error) {
      setNotice(error.message)
      return
    }
    navigate(`/pos/receipt/${data}`)
  }

  async function quickCreateCustomer() {
    if (!quickCustomerName.trim()) {
      setNotice('Enter a customer name first.')
      return
    }
    if (!supabase) {
      const demoCustomerId = `demo-customer-${Date.now()}`
      setCustomerId(demoCustomerId)
      setNotice(`Demo customer ${quickCustomerName} selected for this credit sale.`)
      setQuickCustomerName('')
      setQuickCustomerPhone('')
      return
    }

    const { data, error } = await supabase
      .from('customers')
      .insert({
        name: quickCustomerName.trim(),
        phone: quickCustomerPhone.trim() || null,
      })
      .select('*')
      .single()

    if (error) {
      setNotice(error.message)
      return
    }

    setCustomerId(data.id)
    setQuickCustomerName('')
    setQuickCustomerPhone('')
    await reloadCustomers()
  }

  return (
    <section className="page pos-grid">
      <div className="pos-topbar">
        <div className="pos-title">
          <span className="eyebrow">Counter</span>
          <h1>Point of sale</h1>
          <p>Fast checkout for hardware inventory, credit customers, and receipts.</p>
        </div>
        <div className="pos-metrics">
          <Kpi label="Products" value={loading ? '...' : String(products.length)} />
          <Kpi label="Low stock" value={String(lowStockCount)} />
          <Kpi label="Cart items" value={String(cartQuantity)} />
        </div>
      </div>

      <div className="panel product-picker">
        <div className="pos-toolbar">
          <label className="search-box pos-search">
            <Search size={18} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by item, SKU, or old code"
            />
            {query && (
              <button className="ghost-icon" type="button" onClick={() => setQuery('')} title="Clear search">
                <X size={16} />
              </button>
            )}
          </label>
          <div className="stock-tabs">
            {(['all', 'available', 'low'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                className={stockFilter === filter ? 'active' : ''}
                onClick={() => setStockFilter(filter)}
              >
                {filter === 'all' ? 'All' : filter === 'available' ? 'In stock' : 'Low'}
              </button>
            ))}
          </div>
        </div>

        <div className="category-strip">
          <button
            type="button"
            className={!categoryId ? 'active' : ''}
            onClick={() => setCategoryId('')}
          >
            All categories
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={categoryId === category.id ? 'active' : ''}
              onClick={() => setCategoryId(category.id)}
            >
              {category.name}
            </button>
          ))}
        </div>

        <div className="product-list product-card-grid">
          {filteredProducts.map((product) => (
            <button
              className="product-row"
              key={product.id}
              type="button"
              onClick={() => addProduct(product)}
              disabled={product.quantity_on_hand <= 0}
            >
              <div>
                <span className="sku-pill">{product.sku}</span>
                <strong>{product.name}</strong>
                <span>
                  {product.categories?.name ?? 'Uncategorized'}
                </span>
              </div>
              <div className="product-price">
                <strong>{formatMoney(product.selling_price)}</strong>
                <span className={product.quantity_on_hand <= 5 ? 'danger' : ''}>
                  {product.quantity_on_hand} in stock
                </span>
              </div>
              <span className="add-affordance">
                <Plus size={16} />
                Add
              </span>
            </button>
          ))}
          {filteredProducts.length === 0 && (
            <div className="empty-state">
              <Search size={22} />
              <strong>No matching products</strong>
              <span>Try another search or category.</span>
            </div>
          )}
        </div>
      </div>

      <aside className="panel cart-panel">
        <div className="cart-title">
          <div>
            <h2>Current sale</h2>
            <span>{cart.length} lines / {cartQuantity} items</span>
          </div>
          {cart.length > 0 && (
            <button className="ghost-button" type="button" onClick={clearCart}>
              <Trash2 size={15} />
              Clear
            </button>
          )}
        </div>
        <div className="cart-lines">
          {cart.length === 0 && <p className="empty">Select products to start a sale.</p>}
          {cart.map((line) => (
            <div className="cart-line" key={line.product.id}>
              <div>
                <strong>{line.product.name}</strong>
                <span>{formatMoney(line.product.selling_price)} each / {formatMoney(line.product.selling_price * line.quantity)}</span>
              </div>
              <div className="qty-control">
                <button type="button" onClick={() => updateQty(line.product.id, line.quantity - 1)} title="Decrease">
                  <Minus size={14} />
                </button>
                <input
                  type="number"
                  min="1"
                  max={line.product.quantity_on_hand}
                  value={line.quantity}
                  onChange={(event) => updateQty(line.product.id, Number(event.target.value))}
                />
                <button type="button" onClick={() => updateQty(line.product.id, line.quantity + 1)} title="Increase">
                  <Plus size={14} />
                </button>
              </div>
              <button
                className="line-remove"
                type="button"
                onClick={() => updateQty(line.product.id, 0)}
                title="Remove item"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>

        <div className="checkout-controls">
          <div className="checkout-section-label">
            <Tag size={16} />
            Discount
          </div>
          <div className="segmented">
            <button
              className={discountMode === 'amount' ? 'active' : ''}
              type="button"
              onClick={() => setDiscountMode('amount')}
            >
              Amount
            </button>
            <button
              className={discountMode === 'percent' ? 'active' : ''}
              type="button"
              onClick={() => setDiscountMode('percent')}
            >
              Percent
            </button>
          </div>
          <label>
            Discount value
            <input
              type="number"
              min="0"
              value={discountInput}
              onChange={(event) => setDiscountInput(Number(event.target.value))}
            />
          </label>
          <div className="discount-shortcuts">
            <button type="button" onClick={() => setDiscountInput(0)}>None</button>
            <button type="button" onClick={() => { setDiscountMode('percent'); setDiscountInput(5) }}>5%</button>
            <button type="button" onClick={() => { setDiscountMode('percent'); setDiscountInput(10) }}>10%</button>
          </div>
          <div className="checkout-section-label">
            <CreditCard size={16} />
            Payment
          </div>
          <div className="payment-grid">
            {paymentOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={paymentMethod === option.value ? 'active' : ''}
                onClick={() => setPaymentMethod(option.value)}
              >
                <option.icon size={18} />
                {option.label}
              </button>
            ))}
          </div>
          {paymentMethod === 'credit' && (
            <div className="credit-customer-panel">
              <label>
                Customer
                <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  <option value="">Choose customer</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mini-grid">
                <label>
                  New name
                  <input
                    value={quickCustomerName}
                    onChange={(event) => setQuickCustomerName(event.target.value)}
                  />
                </label>
                <label>
                  Phone
                  <input
                    value={quickCustomerPhone}
                    onChange={(event) => setQuickCustomerPhone(event.target.value)}
                  />
                </label>
              </div>
              <button className="secondary-action" type="button" onClick={quickCreateCustomer}>
                Add customer
              </button>
              {selectedCustomer && (
                <p className="selected-customer">Selected: {selectedCustomer.name}</p>
              )}
            </div>
          )}
        </div>

        <div className="totals">
          <div>
            <span>Subtotal</span>
            <strong>{formatMoney(subtotal)}</strong>
          </div>
          <div>
            <span>Discount</span>
            <strong>{formatMoney(discountAmount)}</strong>
          </div>
          <div className="grand-total">
            <span>Total</span>
            <strong>{formatMoney(total)}</strong>
          </div>
          <small>Estimated profit: {formatMoney(total - totalCost)}</small>
        </div>
        {notice && <p className="notice">{notice}</p>}
        <button className="primary-action" type="button" onClick={completeSale} disabled={saving}>
          <CreditCard size={18} />
          {saving ? 'Completing...' : 'Complete sale'}
        </button>
      </aside>
    </section>
  )
}

function ProductsPage({ staff }: { staff: Staff }) {
  const { products, reload } = useProducts()
  const { categories } = useCategories()
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [newProduct, setNewProduct] = useState({
    sku: '',
    legacy_code: '',
    name: '',
    category_id: '',
    buying_price: 0,
    selling_price: 0,
    quantity_on_hand: 0,
    unit: 'pc',
  })
  const [editProductId, setEditProductId] = useState('')
  const [editProduct, setEditProduct] = useState({
    name: '',
    category_id: '',
    buying_price: 0,
    selling_price: 0,
    quantity_on_hand: 0,
    unit: 'pc',
    active: true,
  })
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const selected = products.find((product) => product.id === editProductId)
    if (!selected) return
    setEditProduct({
      name: selected.name,
      category_id: selected.category_id ?? '',
      buying_price: selected.buying_price,
      selling_price: selected.selling_price,
      quantity_on_hand: selected.quantity_on_hand,
      unit: selected.unit,
      active: selected.active,
    })
  }, [editProductId, products])

  if (!canManage(staff.role)) return <NoAccess />

  const filtered = products.filter((product) => {
    const matchesSearch = `${product.name} ${product.sku} ${product.legacy_code ?? ''}`
      .toLowerCase()
      .includes(query.toLowerCase())
    const matchesCategory = !categoryFilter || product.category_id === categoryFilter
    return matchesSearch && matchesCategory
  })

  async function addProduct() {
    if (!newProduct.sku.trim() || !newProduct.name.trim()) return
    if (!supabase) {
      setNotice('Demo mode: product form is ready.')
      return
    }

    const { error } = await supabase.from('products').insert({
      ...newProduct,
      category_id: newProduct.category_id || null,
      legacy_code: newProduct.legacy_code || null,
    })

    setNotice(error ? error.message : 'Product added.')
    if (!error) {
      setNewProduct({
        sku: '',
        legacy_code: '',
        name: '',
        category_id: '',
        buying_price: 0,
        selling_price: 0,
        quantity_on_hand: 0,
        unit: 'pc',
      })
      reload()
    }
  }

  async function updateProduct() {
    if (!editProductId) return
    if (!supabase) {
      setNotice('Demo mode: product edit form is ready.')
      return
    }

    const original = products.find((product) => product.id === editProductId)
    const { error } = await supabase
      .from('products')
      .update({
        name: editProduct.name,
        category_id: editProduct.category_id || null,
        buying_price: editProduct.buying_price,
        selling_price: editProduct.selling_price,
        unit: editProduct.unit,
        active: editProduct.active,
      })
      .eq('id', editProductId)

    if (error) {
      setNotice(error.message)
      return
    }

    if (original && original.quantity_on_hand !== editProduct.quantity_on_hand) {
      const { error: stockError } = await supabase.rpc('adjust_stock', {
        p_product_id: editProductId,
        p_new_quantity: editProduct.quantity_on_hand,
        p_note: 'Adjusted from product editor',
      })

      if (stockError) {
        setNotice(stockError.message)
        return
      }
    }

    setNotice('Product updated.')
    reload()
  }

  return (
    <section className="page two-column">
      <div>
        <PageTitle eyebrow="Catalog" title="Products" aside={`${products.length} active products`} />
        <div className="toolbar">
          <label className="search-box">
            <Search size={18} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products" />
          </label>
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <DataTable
          headers={['SKU', 'Product', 'Category', 'Buy', 'Sell', 'Stock']}
          rows={filtered.map((product) => [
            product.sku,
            product.name,
            product.categories?.name ?? 'Uncategorized',
            formatMoney(product.buying_price),
            formatMoney(product.selling_price),
            String(product.quantity_on_hand),
          ])}
        />
      </div>
      <div className="panel form-panel">
        <h2>Add product</h2>
        <label>
          SKU
          <input value={newProduct.sku} onChange={(event) => setNewProduct({ ...newProduct, sku: event.target.value })} />
        </label>
        <label>
          Name
          <input value={newProduct.name} onChange={(event) => setNewProduct({ ...newProduct, name: event.target.value })} />
        </label>
        <label>
          Category
          <select
            value={newProduct.category_id}
            onChange={(event) => setNewProduct({ ...newProduct, category_id: event.target.value })}
          >
            <option value="">Uncategorized</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <div className="mini-grid">
          <label>
            Buy
            <input
              type="number"
              min="0"
              value={newProduct.buying_price}
              onChange={(event) => setNewProduct({ ...newProduct, buying_price: Number(event.target.value) })}
            />
          </label>
          <label>
            Sell
            <input
              type="number"
              min="0"
              value={newProduct.selling_price}
              onChange={(event) => setNewProduct({ ...newProduct, selling_price: Number(event.target.value) })}
            />
          </label>
        </div>
        <div className="mini-grid">
          <label>
            Stock
            <input
              type="number"
              min="0"
              value={newProduct.quantity_on_hand}
              onChange={(event) => setNewProduct({ ...newProduct, quantity_on_hand: Number(event.target.value) })}
            />
          </label>
          <label>
            Unit
            <input value={newProduct.unit} onChange={(event) => setNewProduct({ ...newProduct, unit: event.target.value })} />
          </label>
        </div>
        <label>
          Old code
          <input
            value={newProduct.legacy_code}
            onChange={(event) => setNewProduct({ ...newProduct, legacy_code: event.target.value })}
          />
        </label>
        {notice && <p className="notice">{notice}</p>}
        <button className="primary-action" type="button" onClick={addProduct}>
          Add product
        </button>
        <h2>Update product</h2>
        <label>
          Product
          <select value={editProductId} onChange={(event) => setEditProductId(event.target.value)}>
            <option value="">Choose product</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.sku} - {product.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Name
          <input
            value={editProduct.name}
            onChange={(event) => setEditProduct({ ...editProduct, name: event.target.value })}
            disabled={!editProductId}
          />
        </label>
        <label>
          Category
          <select
            value={editProduct.category_id}
            onChange={(event) => setEditProduct({ ...editProduct, category_id: event.target.value })}
            disabled={!editProductId}
          >
            <option value="">Uncategorized</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <div className="mini-grid">
          <label>
            Buy
            <input
              type="number"
              min="0"
              value={editProduct.buying_price}
              onChange={(event) => setEditProduct({ ...editProduct, buying_price: Number(event.target.value) })}
              disabled={!editProductId}
            />
          </label>
          <label>
            Sell
            <input
              type="number"
              min="0"
              value={editProduct.selling_price}
              onChange={(event) => setEditProduct({ ...editProduct, selling_price: Number(event.target.value) })}
              disabled={!editProductId}
            />
          </label>
        </div>
        <div className="mini-grid">
          <label>
            Stock
            <input
              type="number"
              min="0"
              value={editProduct.quantity_on_hand}
              onChange={(event) => setEditProduct({ ...editProduct, quantity_on_hand: Number(event.target.value) })}
              disabled={!editProductId}
            />
          </label>
          <label>
            Unit
            <input
              value={editProduct.unit}
              onChange={(event) => setEditProduct({ ...editProduct, unit: event.target.value })}
              disabled={!editProductId}
            />
          </label>
        </div>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={editProduct.active}
            onChange={(event) => setEditProduct({ ...editProduct, active: event.target.checked })}
            disabled={!editProductId}
          />
          Active
        </label>
        <button className="primary-action" type="button" onClick={updateProduct} disabled={!editProductId}>
          Update product
        </button>
      </div>
    </section>
  )
}

function StockPage({ staff }: { staff: Staff }) {
  const { products } = useProducts()
  const [productId, setProductId] = useState(products[0]?.id ?? '')
  const [newQty, setNewQty] = useState(0)
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [notice, setNotice] = useState('')

  const loadMovements = useCallback(async () => {
    if (!supabase || !canManage(staff.role)) return
    const { data } = await supabase
      .from('stock_movements')
      .select('*, products(sku, name)')
      .order('created_at', { ascending: false })
      .limit(25)
    if (data) setMovements(data as StockMovement[])
  }, [staff.role])

  useEffect(() => {
    loadMovements()
  }, [loadMovements])

  if (!canManage(staff.role)) return <NoAccess />

  async function saveAdjustment() {
    if (!supabase) {
      setNotice('Demo mode: stock adjustment form is ready.')
      return
    }
    const { error } = await supabase.rpc('adjust_stock', {
      p_product_id: productId,
      p_new_quantity: newQty,
      p_note: 'Adjusted from web POS',
    })
    setNotice(error ? error.message : 'Stock adjusted.')
    if (!error) loadMovements()
  }

  return (
    <section className="page two-column">
      <div>
        <PageTitle eyebrow="Inventory" title="Stock adjustments" aside="Owner/admin" />
        <div className="panel form-panel">
          <label>
            Product
            <select value={productId} onChange={(event) => setProductId(event.target.value)}>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku} - {product.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            New quantity
            <input type="number" min="0" value={newQty} onChange={(event) => setNewQty(Number(event.target.value))} />
          </label>
          {notice && <p className="notice">{notice}</p>}
          <button className="primary-action" type="button" onClick={saveAdjustment}>
            Save adjustment
          </button>
        </div>
      </div>
      <div className="panel">
        <h2>Recent stock movements</h2>
        <DataTable
          headers={['Date', 'Product', 'Type', 'Change', 'Note']}
          rows={movements.map((movement) => [
            new Date(movement.created_at).toLocaleString(),
            movement.products?.name ?? movement.product_id,
            movement.movement_type,
            String(movement.change_qty),
            movement.note ?? '-',
          ])}
        />
      </div>
      <LowStockPanel products={products} />
    </section>
  )
}

function SalesPage({ staff }: { staff: Staff }) {
  const [sales, setSales] = useState<Sale[]>(fallbackSales)
  const [saleSearch, setSaleSearch] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  useEffect(() => {
    if (!supabase) return
    const query = supabase
      .from('sales')
      .select('*, staff(full_name), customers(name, phone)')
      .order('created_at', { ascending: false })
      .limit(100)

    if (!canManage(staff.role)) query.eq('cashier_id', staff.id)
    query.then(({ data }) => {
      if (data) setSales(data as Sale[])
    })
  }, [staff])

  const filteredSales = sales.filter((sale) => {
    const matchesSearch = `${sale.sale_number} ${sale.staff?.full_name ?? ''} ${sale.customers?.name ?? ''}`
      .toLowerCase()
      .includes(saleSearch.toLowerCase())
    const matchesPayment = !paymentFilter || sale.payment_method === paymentFilter
    const matchesStatus = !statusFilter || sale.status === statusFilter
    return matchesSearch && matchesPayment && matchesStatus
  })

  return (
    <section className="page">
      <PageTitle eyebrow="Transactions" title="Sales history" aside="Latest 100" />
      <div className="toolbar three-tools">
        <label className="search-box">
          <Search size={18} />
          <input
            value={saleSearch}
            onChange={(event) => setSaleSearch(event.target.value)}
            placeholder="Search sale, cashier, customer"
          />
        </label>
        <select value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}>
          <option value="">All payments</option>
          <option value="cash">Cash</option>
          <option value="mpesa">M-Pesa</option>
          <option value="bank_card">Bank/Card</option>
          <option value="credit">Credit</option>
        </select>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="">All statuses</option>
          <option value="completed">Completed</option>
          <option value="voided">Voided</option>
        </select>
      </div>
      <DataTable
        headers={['Sale', 'Date', 'Cashier', 'Payment', 'Status', 'Total']}
        rows={filteredSales.map((sale) => [
          <Link key={sale.id} to={`/sales/${sale.id}`}>
            {sale.sale_number}
          </Link>,
          new Date(sale.created_at).toLocaleString(),
          sale.staff?.full_name ?? (sale.cashier_id === staff.id ? staff.full_name : sale.cashier_id),
          sale.payment_method.replace('_', '/'),
          sale.status,
          formatMoney(sale.total_amount),
        ])}
      />
    </section>
  )
}

function SaleDetailPage({ staff, receiptMode = false }: { staff: Staff; receiptMode?: boolean }) {
  const { id } = useParams()
  const [sale, setSale] = useState<Sale | null>(fallbackSales[0])
  const [items, setItems] = useState<SaleItem[]>([])
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    async function loadSale() {
      if (!supabase || !id) return
      const [{ data: saleRow }, { data: itemRows }] = await Promise.all([
        supabase
          .from('sales')
          .select('*, staff(full_name), customers(name, phone)')
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('sale_items')
          .select('*, products(sku, name)')
          .eq('sale_id', id)
          .order('created_at'),
      ])
      if (saleRow) setSale(saleRow as Sale)
      if (itemRows) setItems(itemRows as SaleItem[])
    }

    loadSale()
  }, [id])

  async function voidCurrentSale() {
    if (!sale || !supabase) {
      setNotice('Demo mode: void flow is ready.')
      return
    }

    setSaving(true)
    const { error } = await supabase.rpc('void_sale', {
      p_sale_id: sale.id,
      p_note: 'Voided from web POS',
    })
    setSaving(false)
    if (error) {
      setNotice(error.message)
      return
    }
    setSale({ ...sale, status: 'voided' })
    setNotice('Sale voided and stock restored.')
  }

  if (!sale) {
    return (
      <section className="page">
        <div className="panel">Sale not found.</div>
      </section>
    )
  }

  const printableItems =
    items.length > 0
      ? items
      : [
          {
            id: 'demo-item',
            sale_id: sale.id,
            product_id: 'prod-1',
            quantity: 3,
            unit_price: 950,
            unit_cost: 800,
            line_discount: 0,
            line_total: 2850,
            products: { sku: 'CBM-0001', name: 'MOMBASA CEMENT SILVER' },
          },
        ]

  return (
    <section className="page receipt-page">
      <PageTitle
        eyebrow={receiptMode ? 'Receipt' : 'Sale detail'}
        title={sale.sale_number}
        aside={sale.status}
      />
      <div className="receipt-layout">
        <div className="panel receipt-card">
          <div className="receipt-header">
            <div>
              <h2>Elshadai Hardware</h2>
              <p>Musembe POS</p>
            </div>
            <strong>{sale.sale_number}</strong>
          </div>
          <dl className="receipt-meta">
            <div>
              <dt>Date</dt>
              <dd>{new Date(sale.created_at).toLocaleString()}</dd>
            </div>
            <div>
              <dt>Cashier</dt>
              <dd>{sale.staff?.full_name ?? staff.full_name}</dd>
            </div>
            <div>
              <dt>Payment</dt>
              <dd>{sale.payment_method.replace('_', '/')}</dd>
            </div>
            {sale.customers && (
              <div>
                <dt>Customer</dt>
                <dd>{sale.customers.name}</dd>
              </div>
            )}
          </dl>
          <DataTable
            headers={['SKU', 'Item', 'Qty', 'Price', 'Total']}
            rows={printableItems.map((item) => [
              item.products?.sku ?? item.product_id,
              item.products?.name ?? 'Product',
              String(item.quantity),
              formatMoney(item.unit_price),
              formatMoney(item.line_total),
            ])}
          />
          <div className="receipt-totals">
            <div>
              <span>Subtotal</span>
              <strong>{formatMoney(sale.subtotal)}</strong>
            </div>
            <div>
              <span>Discount</span>
              <strong>{formatMoney(sale.discount_amount)}</strong>
            </div>
            <div>
              <span>Total</span>
              <strong>{formatMoney(sale.total_amount)}</strong>
            </div>
          </div>
        </div>
        <aside className="panel form-panel">
          <button className="primary-action" type="button" onClick={() => window.print()}>
            <Printer size={18} />
            Print receipt
          </button>
          {canManage(staff.role) && sale.status !== 'voided' && (
            <button
              className="danger-action"
              type="button"
              onClick={voidCurrentSale}
              disabled={saving}
            >
              Void sale
            </button>
          )}
          {notice && <p className="notice">{notice}</p>}
          <Link to="/sales">Back to sales</Link>
        </aside>
      </div>
    </section>
  )
}

function CustomersPage({ staff }: { staff: Staff }) {
  const { customers, reload } = useCustomers()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [paymentCustomerId, setPaymentCustomerId] = useState('')
  const [paymentAmount, setPaymentAmount] = useState(0)
  const [notice, setNotice] = useState('')

  async function createCustomer() {
    if (!name.trim()) return
    if (!supabase) {
      setNotice('Demo mode: customer form is ready.')
      return
    }
    const { error } = await supabase.from('customers').insert({ name, phone })
    setNotice(error ? error.message : 'Customer added.')
    if (!error) {
      setName('')
      setPhone('')
      reload()
    }
  }

  async function recordPayment() {
    if (!paymentCustomerId || paymentAmount <= 0) return
    if (!supabase) {
      setNotice('Demo mode: customer payment form is ready.')
      return
    }
    const { error } = await supabase.rpc('record_customer_payment', {
      p_customer_id: paymentCustomerId,
      p_amount: paymentAmount,
      p_note: 'Payment received at counter',
    })
    setNotice(error ? error.message : 'Payment recorded.')
    if (!error) {
      setPaymentAmount(0)
      reload()
    }
  }

  return (
    <section className="page two-column">
      <div>
        <PageTitle eyebrow="Credit ledger" title="Customers" aside={canManage(staff.role) ? 'Full access' : 'Create and use'} />
        <DataTable
          headers={['Name', 'Phone', 'Balance']}
          rows={customers.map((customer) => [
            customer.name,
            customer.phone ?? '-',
            formatMoney(customer.balance_owed ?? 0),
          ])}
        />
      </div>
      <div className="panel form-panel">
        <h2>Quick add</h2>
        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          Phone
          <input value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
        {notice && <p className="notice">{notice}</p>}
        <button className="primary-action" type="button" onClick={createCustomer}>
          Add customer
        </button>
        {canManage(staff.role) && (
          <>
            <h2>Record payment</h2>
            <label>
              Customer
              <select
                value={paymentCustomerId}
                onChange={(event) => setPaymentCustomerId(event.target.value)}
              >
                <option value="">Choose customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Amount paid
              <input
                type="number"
                min="0"
                value={paymentAmount}
                onChange={(event) => setPaymentAmount(Number(event.target.value))}
              />
            </label>
            <button className="primary-action" type="button" onClick={recordPayment}>
              Record payment
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function ExpensesPage({ staff }: { staff: Staff }) {
  const { categories } = useExpenseCategories()
  const [amount, setAmount] = useState(0)
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [summaryRows, setSummaryRows] = useState<Array<{ category: string; total_amount: number }>>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [notice, setNotice] = useState('')

  useEffect(() => {
    setCategoryId((current) => current || categories[0]?.id || '')
  }, [categories])

  const loadExpenses = useCallback(async () => {
    if (!supabase || !canManage(staff.role)) return
    const [{ data: summaryData }, { data: expenseData }] = await Promise.all([
      supabase.from('v_expense_summary_month').select('*'),
      supabase
        .from('expenses')
        .select('*, expense_categories(name)')
        .order('expense_date', { ascending: false })
        .limit(25),
    ])
    if (summaryData) setSummaryRows(summaryData as Array<{ category: string; total_amount: number }>)
    if (expenseData) setExpenses(expenseData as Expense[])
  }, [staff.role])

  useEffect(() => {
    loadExpenses()
  }, [loadExpenses])

  if (!canManage(staff.role)) return <NoAccess />

  async function addExpense() {
    if (!supabase) {
      setNotice('Demo mode: expense form is ready.')
      return
    }
    const { error } = await supabase.from('expenses').insert({
      category_id: categoryId,
      amount,
      description,
      recorded_by: staff.id,
    })
    setNotice(error ? error.message : 'Expense recorded.')
    if (!error) {
      setAmount(0)
      setDescription('')
      loadExpenses()
    }
  }

  return (
    <section className="page two-column">
      <div>
        <PageTitle eyebrow="Operating costs" title="Expenses" aside="Owner/admin" />
        <DataTable
          headers={['Category', 'This month']}
          rows={(summaryRows.length
            ? summaryRows
            : categories.map((category) => ({ category: category.name, total_amount: 0 }))
          ).map((row) => [row.category, formatMoney(row.total_amount)])}
        />
        <div className="section-gap">
          <h2>Recent expenses</h2>
          <DataTable
            headers={['Date', 'Category', 'Description', 'Amount']}
            rows={expenses.map((expense) => [
              expense.expense_date,
              expense.expense_categories?.name ?? expense.category_id,
              expense.description ?? '-',
              formatMoney(expense.amount),
            ])}
          />
        </div>
      </div>
      <div className="panel form-panel">
        <h2>Record expense</h2>
        <label>
          Category
          <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Amount
          <input type="number" min="0" value={amount} onChange={(event) => setAmount(Number(event.target.value))} />
        </label>
        <label>
          Description
          <input value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        {notice && <p className="notice">{notice}</p>}
        <button className="primary-action" type="button" onClick={addExpense}>
          Save expense
        </button>
      </div>
    </section>
  )
}

function DashboardPage({ staff }: { staff: Staff }) {
  const { products } = useProducts()
  const [sales, setSales] = useState(fallbackSales)
  const [daily, setDaily] = useState<DailySummary | null>(null)
  const [monthly, setMonthly] = useState<MonthlySummary[]>([])
  const [netProfit, setNetProfit] = useState({
    gross_profit: 0,
    total_expenses: 0,
    net_profit: 0,
  })

  useEffect(() => {
    if (!supabase || !canManage(staff.role)) return
    Promise.all([
      supabase.from('sales').select('*').order('created_at', { ascending: false }).limit(25),
      supabase.from('v_daily_summary').select('*').limit(1),
      supabase.from('v_monthly_summary').select('*').limit(6),
      supabase.from('v_net_profit_month').select('*').maybeSingle(),
    ]).then(([salesResult, dailyResult, monthlyResult, netProfitResult]) => {
      if (salesResult.data) setSales(salesResult.data as Sale[])
      if (dailyResult.data?.[0]) setDaily(dailyResult.data[0] as DailySummary)
      if (monthlyResult.data) setMonthly([...monthlyResult.data].reverse() as MonthlySummary[])
      if (netProfitResult.data) {
        setNetProfit(netProfitResult.data as typeof netProfit)
      }
    })
  }, [staff.role])

  if (!canManage(staff.role)) return <NoAccess />

  const totalStockCost = products.reduce((sum, product) => sum + product.buying_price * product.quantity_on_hand, 0)
  const totalStockRetail = products.reduce((sum, product) => sum + product.selling_price * product.quantity_on_hand, 0)
  const lowStock = products.filter((product) => product.quantity_on_hand <= 5)
  const totalSales = daily?.total_sales ?? sales.reduce((sum, sale) => sum + sale.total_amount, 0)
  const grossProfit =
    daily?.gross_profit ?? sales.reduce((sum, sale) => sum + sale.total_amount - sale.total_cost, 0)

  const chartData = monthly.length
    ? monthly.map((month) => ({
        name: new Date(month.sale_month).toLocaleDateString('en-KE', {
          month: 'short',
        }),
        sales: month.total_sales,
        profit: month.gross_profit,
      }))
    : [
        { name: 'Today', sales: totalSales, profit: grossProfit },
        { name: 'Stock cost', sales: totalStockCost, profit: 0 },
        { name: 'Retail value', sales: totalStockRetail, profit: 0 },
      ]

  return (
    <section className="page dashboard">
      <PageTitle eyebrow="Financial view" title="Dashboard" aside="Daily, stock, monthly" />
      <div className="kpi-grid">
        <Kpi label="Today sales" value={formatMoney(totalSales)} />
        <Kpi label="Transactions" value={String(daily?.transactions ?? sales.length)} />
        <Kpi label="Gross profit" value={formatMoney(grossProfit)} />
        <Kpi label="Net profit month" value={formatMoney(netProfit.net_profit || grossProfit)} />
      </div>
      <div className="kpi-grid stock-kpis">
        <Kpi label="Stock at cost" value={formatMoney(totalStockCost)} />
        <Kpi label="Stock at retail" value={formatMoney(totalStockRetail)} />
        <Kpi label="Low stock items" value={String(lowStock.length)} />
        <Kpi label="Month expenses" value={formatMoney(netProfit.total_expenses)} />
      </div>
      <div className="panel chart-panel">
        <h2>Snapshot</h2>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" />
            <YAxis tickFormatter={(value) => `${Number(value) / 1000}k`} />
            <Tooltip formatter={(value) => formatMoney(Number(value))} />
            <Bar dataKey="sales" fill="#2563eb" radius={[5, 5, 0, 0]} />
            <Bar dataKey="profit" fill="#16a34a" radius={[5, 5, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <LowStockPanel products={products} />
    </section>
  )
}

function StaffPage({ staff }: { staff: Staff }) {
  const [staffRows, setStaffRows] = useState<Staff[]>([demoStaff])
  const [notice, setNotice] = useState('')
  const [newStaffId, setNewStaffId] = useState('')
  const [newStaffName, setNewStaffName] = useState('')
  const [newStaffPhone, setNewStaffPhone] = useState('')
  const [newStaffRole, setNewStaffRole] = useState<Role>('cashier')
  const [newStaffActive, setNewStaffActive] = useState(true)
  const [saving, setSaving] = useState(false)

  const loadStaff = useCallback(async () => {
    if (!supabase || staff.role !== 'owner') return
    const { data } = await supabase.from('staff').select('*').order('created_at')
    if (data) setStaffRows(data as Staff[])
  }, [staff.role])

  useEffect(() => {
    loadStaff()
  }, [loadStaff])

  if (staff.role !== 'owner') return <NoAccess />

  async function updateStaffMember(member: Staff, changes: Partial<Staff>) {
    if (!supabase) {
      setNotice('Demo mode: staff management is ready.')
      return
    }

    const { error } = await supabase.from('staff').update(changes).eq('id', member.id)
    setNotice(error ? error.message : 'Staff member updated.')
    if (!error) loadStaff()
  }

  async function addStaffMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = newStaffId.trim()
    const fullName = newStaffName.trim()
    const phone = newStaffPhone.trim()
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

    if (!id || !fullName) {
      setNotice('Enter the Auth UUID and staff name.')
      return
    }

    if (!uuidPattern.test(id)) {
      setNotice('Use the full Auth user UUID from Supabase Authentication.')
      return
    }

    if (!supabase) {
      setNotice('Demo mode: staff form is ready.')
      return
    }

    setSaving(true)
    const { error } = await supabase.from('staff').insert({
      id,
      full_name: fullName,
      role: newStaffRole,
      phone: phone || null,
      active: newStaffActive,
    })
    setSaving(false)

    if (error) {
      setNotice(error.message)
      return
    }

    setNotice('Staff member added.')
    setNewStaffId('')
    setNewStaffName('')
    setNewStaffPhone('')
    setNewStaffRole('cashier')
    setNewStaffActive(true)
    loadStaff()
  }

  return (
    <section className="page two-column">
      <div>
        <PageTitle eyebrow="Owner" title="Staff management" aside={`${staffRows.length} staff rows`} />
        <DataTable
          headers={['Name', 'Role', 'Phone', 'Active']}
          rows={staffRows.map((member) => [
            member.full_name,
            <select
              key={`${member.id}-role`}
              value={member.role}
              onChange={(event) =>
                updateStaffMember(member, { role: event.target.value as Role })
              }
              disabled={member.id === staff.id}
            >
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
              <option value="cashier">Cashier</option>
            </select>,
            member.phone ?? '-',
            <label key={`${member.id}-active`} className="inline-check">
              <input
                type="checkbox"
                checked={member.active}
                onChange={(event) => updateStaffMember(member, { active: event.target.checked })}
                disabled={member.id === staff.id}
              />
              Active
            </label>,
          ])}
        />
      </div>
      <form className="panel staff-form" onSubmit={addStaffMember}>
        <div className="panel-heading">
          <div>
            <h2>Add staff</h2>
            <p className="muted">Link a Supabase Auth login to this POS.</p>
          </div>
          <span className="panel-icon">
            <UserPlus size={20} />
          </span>
        </div>
        <p className="muted">
          Create the login in Supabase Authentication first, then insert a matching `staff` row
          with that user's Auth UUID. This keeps password handling inside Supabase Auth.
        </p>
        <label>
          Auth user UUID
          <input
            value={newStaffId}
            onChange={(event) => setNewStaffId(event.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </label>
        <label>
          Full name
          <input
            value={newStaffName}
            onChange={(event) => setNewStaffName(event.target.value)}
            placeholder="Staff member name"
          />
        </label>
        <div className="mini-grid">
          <label>
            Role
            <select
              value={newStaffRole}
              onChange={(event) => setNewStaffRole(event.target.value as Role)}
            >
              <option value="cashier">Cashier</option>
              <option value="admin">Admin</option>
              <option value="owner">Owner</option>
            </select>
          </label>
          <label>
            Phone
            <input
              value={newStaffPhone}
              onChange={(event) => setNewStaffPhone(event.target.value)}
              placeholder="Optional"
            />
          </label>
        </div>
        <label className="inline-check staff-active-check">
          <input
            type="checkbox"
            checked={newStaffActive}
            onChange={(event) => setNewStaffActive(event.target.checked)}
          />
          Active login
        </label>
        <button className="primary-action" type="submit" disabled={saving}>
          <UserPlus size={18} />
          {saving ? 'Adding staff...' : 'Add staff member'}
        </button>
        {notice && <p className="notice">{notice}</p>}
      </form>
    </section>
  )
}

function SettingsPage({ staff }: { staff: Staff }) {
  const { settings, setSettings } = useAppSettings()
  const [notice, setNotice] = useState('')

  if (!canManage(staff.role)) return <NoAccess />

  async function saveSettings() {
    if (!supabase) {
      setNotice('Demo mode: settings form is ready.')
      return
    }

    const { error } = await supabase
      .from('app_settings')
      .update({
        low_stock_threshold: settings.low_stock_threshold,
        currency: settings.currency,
        updated_at: new Date().toISOString(),
      })
      .eq('id', true)

    setNotice(error ? error.message : 'Settings saved.')
  }

  return (
    <section className="page two-column">
      <div>
        <PageTitle eyebrow="Configuration" title="Settings" aside="Global shop settings" />
        <div className="panel form-panel">
          <label>
            Low stock threshold
            <input
              type="number"
              min="0"
              value={settings.low_stock_threshold}
              onChange={(event) =>
                setSettings({ ...settings, low_stock_threshold: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Currency
            <input
              value={settings.currency}
              onChange={(event) => setSettings({ ...settings, currency: event.target.value })}
            />
          </label>
          {notice && <p className="notice">{notice}</p>}
          <button className="primary-action" type="button" onClick={saveSettings}>
            Save settings
          </button>
        </div>
      </div>
      <div className="panel">
        <h2>Database setup</h2>
        <p className="muted">
          Run `supabase/01_schema.sql` first, then `supabase/02_seed_data.sql`. Create the first
          auth user in Supabase and add a matching `staff` row with role `owner`.
        </p>
      </div>
    </section>
  )
}

function LowStockPanel({ products }: { products: Product[] }) {
  const lowStock = products.filter((product) => product.quantity_on_hand <= 5)

  return (
    <div className="panel">
      <h2>Low stock</h2>
      <div className="compact-list">
        {lowStock.length === 0 && <p className="empty">No low-stock products.</p>}
        {lowStock.map((product) => (
          <div key={product.id}>
            <strong>{product.name}</strong>
            <span>{product.quantity_on_hand} left</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function PageTitle({ eyebrow, title, aside }: { eyebrow: string; title: string; aside?: string }) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
      </div>
      {aside && <span className="muted">{aside}</span>}
    </div>
  )
}

function DataTable({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="empty">No records found.</p>}
    </div>
  )
}

function NoAccess() {
  return (
    <div className="page">
      <div className="panel">
        <h1>Restricted</h1>
        <p className="muted">Your role does not have access to this screen.</p>
        <Link to="/pos">Return to POS</Link>
      </div>
    </div>
  )
}

export default App
