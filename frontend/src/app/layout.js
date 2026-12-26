import './globals.css';
export const metadata = { title: 'Gotchu', description: 'Order cancelled? Gotchu.' };
export default function RootLayout({ children }) {
  return (
    <html lang="en"><body>
      <header><img src="/logo.png" alt="" width="40" height="40" /><b>Gotchu</b><small>Delivery help</small></header>
      {children}
    </body></html>
  );
}
