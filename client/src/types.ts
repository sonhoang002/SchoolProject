export interface User {
  id: number;
  role: 'librarian' | 'patron';
  name: string;
  email: string;
  isAdmin: boolean;
  card: string | null;
}

export interface Paged<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CatalogRow {
  book_id: number;
  title: string;
  publication_year: number | null;
  publication_month: number | null;
  list_price: number;
  publisher_name: string | null;
  category_path: string | null;
  authors: string | null;
  total_copies: number;
  available_copies: number;
}

export interface Category {
  category_id: number;
  category_name: string;
  has_children: boolean;
}

export interface Contributor {
  author_id: number;
  first_name: string | null;
  last_name: string;
  role_code: string;
  role_name: string;
  author_order: number;
}

export interface CopyStatus {
  copy_id: number;
  barcode: string;
  shelf_location: string;
  copy_condition: 'NEW' | 'GOOD' | 'WORN' | 'DAMAGED';
  inventory_status: 'ACTIVE' | 'MAINTENANCE' | 'LOST' | 'WITHDRAWN';
  availability: 'AVAILABLE' | 'ON_LOAN' | 'MAINTENANCE' | 'LOST' | 'WITHDRAWN';
  due_date: string | null;
}

export interface BookDetail {
  book: {
    book_id: number;
    title: string;
    book_description: string | null;
    list_price: number;
    publication_year: number | null;
    publication_month: number | null;
    category_id: number | null;
    publisher_id: number | null;
    publisher_name: string | null;
    category_path: string | null;
    added_on: string;
  };
  authors: Contributor[];
  copies: CopyStatus[];
  related: { book_id: number; title: string; publication_year: number | null }[];
}

export interface OpenLoan {
  issue_id: number;
  copy_id: number;
  barcode: string;
  book_id: number;
  title: string;
  patron_id: number;
  library_card: string;
  patron_name: string;
  issued_at: string;
  due_date: string;
  returned_at?: string | null;
  renewal_count: number;
  max_renewals?: number;
  days_overdue?: number;
  days_late?: number;
  accrued_fine?: number;
}

export interface PatronSummary {
  patron_id: number;
  library_card: string;
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string | null;
  is_active: number | boolean;
  joined_on: string;
  patron_type_id: number;
  type_name: string;
  department_id: number | null;
  department_name: string | null;
  open_loans: number;
  overdue_loans: number;
  outstanding_balance: number;
}

export interface FineRow {
  fine_id: number;
  issue_id: number;
  fine_type: 'OVERDUE' | 'DAMAGE' | 'LOST';
  amount: number;
  waived_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  fine_status: 'OPEN' | 'SETTLED' | 'WAIVED';
  assessed_at: string;
  patron_id?: number;
  library_card?: string;
  patron_name?: string;
  book_id?: number;
  title: string;
}

export interface Lookups {
  patronTypes: {
    patron_type_id: number;
    type_name: string;
    loan_period_days: number;
    max_active_loans: number;
    max_renewals: number;
    daily_fine_rate: number;
    max_overdue_fine: number;
  }[];
  departments: { department_id: number; department_code: string; department_name: string }[];
  roles: { role_code: string; role_name: string }[];
}
