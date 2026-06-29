"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgeDollarSign, Building2, FileClock, FileText, Gauge, ReceiptText } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [["Overview", "/finance", Gauge], ["Invoices", "/finance/invoices", FileText], ["Payments", "/finance/payments", BadgeDollarSign], ["Vendors", "/finance/vendors", Building2], ["Expenses", "/finance/expenses", ReceiptText], ["Pending", "/finance/pending", FileClock]] as const;
export function FinanceNav() { const path = usePathname(); return <div className="mb-7 overflow-x-auto"><nav className="flex min-w-max gap-1 rounded-xl border bg-card p-1.5 shadow-card" aria-label="Finance navigation">{items.map(([label, href, Icon]) => { const active = href === "/finance" ? path === href : path.startsWith(href); return <Link key={href} href={href} className={cn("flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition", active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground")}><Icon className="size-4" />{label}</Link>; })}</nav></div>; }
