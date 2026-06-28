export type Role = 'owner' | 'admin' | 'cashier'

export type PaymentMethod = 'cash' | 'mpesa' | 'bank_card' | 'credit'

export type Staff = {
  id: string
  full_name: string
  role: Role
  phone?: string | null
  active: boolean
}

export type Category = {
  id: string
  name: string
}

export type Product = {
  id: string
  sku: string
  legacy_code?: string | null
  name: string
  category_id?: string | null
  categories?: Pick<Category, 'name'> | null
  buying_price: number
  selling_price: number
  quantity_on_hand: number
  unit: string
  active: boolean
}

export type Customer = {
  id: string
  name: string
  phone?: string | null
  notes?: string | null
  balance_owed?: number
}

export type Sale = {
  id: string
  sale_number: string
  cashier_id: string
  customer_id?: string | null
  subtotal: number
  discount_amount: number
  total_amount: number
  total_cost: number
  payment_method: PaymentMethod
  status: 'completed' | 'voided'
  created_at: string
  staff?: Pick<Staff, 'full_name'> | null
  customers?: Pick<Customer, 'name' | 'phone'> | null
}

export type SaleItem = {
  id: string
  sale_id: string
  product_id: string
  quantity: number
  unit_price: number
  unit_cost: number
  line_discount: number
  line_total: number
  products?: Pick<Product, 'sku' | 'name'> | null
}

export type StockMovement = {
  id: string
  product_id: string
  change_qty: number
  movement_type: 'sale' | 'restock' | 'adjustment' | 'void_reversal'
  reference_id?: string | null
  note?: string | null
  created_by?: string | null
  created_at: string
  products?: Pick<Product, 'sku' | 'name'> | null
}

export type ExpenseCategory = {
  id: string
  name: string
}

export type Expense = {
  id: string
  category_id: string
  amount: number
  description?: string | null
  expense_date: string
  expense_categories?: Pick<ExpenseCategory, 'name'> | null
}

export type AppSettings = {
  id: boolean
  low_stock_threshold: number
  currency: string
  updated_at: string
}

export type DailySummary = {
  sale_date: string
  transactions: number
  total_sales: number
  total_discounts: number
  gross_profit: number
}

export type MonthlySummary = {
  sale_month: string
  total_sales: number
  total_discounts: number
  gross_profit: number
  transactions: number
}

export type CartLine = {
  product: Product
  quantity: number
}
