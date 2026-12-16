import { Fragment } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import { Spinner } from './components/ui';
import { DOCS, INV_DOCS } from './docs';
import { PATHS } from './paths';
import { useAuth } from './session';

import SignIn from './pages/SignIn';
import FloorApp from './pages/FloorApp';
import DriverApp from './pages/DriverApp';
import Dashboard from './pages/Dashboard';
import Approvals from './pages/Approvals';

import RTBoard from './pages/RTBoard';
import RTOrders from './pages/RTOrders';
import RTOrder from './pages/RTOrder';
import RTCollections from './pages/RTCollections';
import RTCollection from './pages/RTCollection';
import RTJobCards from './pages/RTJobCards';
import RTJobCard from './pages/RTJobCard';
import RTCuring from './pages/RTCuring';
import RTDeliveries from './pages/RTDeliveries';
import RTDelivery from './pages/RTDelivery';
import RTInvoices from './pages/RTInvoices';
import RTInvoice from './pages/RTInvoice';

import DocList from './pages/DocList';
import DocForm from './pages/DocForm';
import DocView from './pages/DocView';

import Payments from './pages/Payments';
import Payment from './pages/Payment';
import PaymentView from './pages/PaymentView';

import Stock from './pages/Stock';
import InvDocList from './pages/InvDocList';
import InvDocForm from './pages/InvDocForm';
import InvDocView from './pages/InvDocView';
import Batches from './pages/Batches';
import BOM from './pages/BOM';
import ProductionOrders from './pages/ProductionOrders';
import ProductionOrderNew from './pages/ProductionOrderNew';
import ProductionOrder from './pages/ProductionOrder';

import GLAccounts from './pages/GLAccounts';
import Vehicles from './pages/Vehicles';
import FixedAssets from './pages/FixedAssets';
import JournalEntries from './pages/JournalEntries';
import JournalEntry from './pages/JournalEntry';
import JournalEntryView from './pages/JournalEntryView';
import PostingPeriods from './pages/PostingPeriods';

import BusinessPartners from './pages/BusinessPartners';
import BusinessPartner from './pages/BusinessPartner';
import Customers from './pages/Customers';
import Items from './pages/Items';
import Reports from './pages/Reports';
import Users from './pages/Users';
import UserForm from './pages/UserForm';
import Audit from './pages/Audit';
import Companies from './pages/Companies';

/** Everything inside needs a signed-in user; others are sent to the sign-in screen and come back afterwards. */
function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') {
    return (
      <div role="status" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--text-2)', fontSize: 15 }}>
        <Spinner size={22} /> Opening Manna ERP…
      </div>
    );
  }
  if (status === 'out') return <Navigate to={PATHS.SignIn} replace state={{ from: location.pathname + location.search }} />;
  return <AppLayout />;
}

/** The plant workers' and drivers' phone apps: signed in, but without the ERP's menus. */
function RequireAuthBare({ app = 'floor' }: { app?: 'floor' | 'driver' }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <div role="status" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}><Spinner size={22} /> Opening…</div>;
  if (status === 'out') return <Navigate to={PATHS.SignIn} replace state={{ from: location.pathname + location.search }} />;
  return app === 'driver' ? <DriverApp /> : <FloorApp />;
}

export default function App() {
  return (
    <Routes>
      <Route path={PATHS.SignIn} element={<SignIn />} />
      <Route path={PATHS.Floor} element={<RequireAuthBare />} />
      <Route path={PATHS.Driver} element={<RequireAuthBare app="driver" />} />
      <Route element={<RequireAuth />}>
        <Route index element={<Dashboard />} />
        <Route path={PATHS.Approvals} element={<Approvals />} />

        {/* Retreading: order → collection → job card → curing → delivery → invoice */}
        <Route path="/retread" element={<Navigate to={PATHS.RTBoard} replace />} />
        <Route path={PATHS.RTBoard} element={<RTBoard />} />
        <Route path={PATHS.RTOrders} element={<RTOrders />} />
        <Route path={PATHS.RTOrderNew} element={<RTOrder />} />
        <Route path={`${PATHS.RTOrders}/:orderNo`} element={<RTOrder />} />
        <Route path={PATHS.RTCollection} element={<RTCollections />} />
        <Route path={`${PATHS.RTCollection}/:orderNo`} element={<RTCollection />} />
        <Route path={PATHS.RTJobCards} element={<RTJobCards />} />
        <Route path={`${PATHS.RTJobCards}/:jobNo`} element={<RTJobCard />} />
        <Route path={PATHS.RTCuring} element={<RTCuring />} />
        <Route path={PATHS.RTDeliveries} element={<RTDeliveries />} />
        <Route path={`${PATHS.RTDeliveries}/:deliveryNo`} element={<RTDelivery />} />
        <Route path={PATHS.RTInvoices} element={<RTInvoices />} />
        <Route path={`${PATHS.RTInvoices}/:invoiceNo`} element={<RTInvoice />} />

        {/* Sales and purchasing documents: one list, one add form and one open view for all ten types */}
        {DOCS.map((d) => (
          <Fragment key={d.type}>
            <Route path={d.path} element={<DocList key={d.type} type={d.type} />} />
            <Route path={`${d.path}/new`} element={<DocForm key={d.type} type={d.type} />} />
            <Route path={`${d.path}/:docNum`} element={<DocView key={d.type} type={d.type} />} />
          </Fragment>
        ))}

        <Route path={PATHS.Payments} element={<Payments key="incoming" kind="incoming" />} />
        <Route path={PATHS.Payment} element={<Payment key="incoming" kind="incoming" />} />
        <Route path={`${PATHS.Payments}/:docNum`} element={<PaymentView key="incoming" kind="incoming" />} />
        <Route path={PATHS.OutgoingPayments} element={<Payments key="outgoing" kind="outgoing" />} />
        <Route path={PATHS.OutgoingPayment} element={<Payment key="outgoing" kind="outgoing" />} />
        <Route path={`${PATHS.OutgoingPayments}/:docNum`} element={<PaymentView key="outgoing" kind="outgoing" />} />

        <Route path={PATHS.Stock} element={<Stock />} />
        {INV_DOCS.map((d) => (
          <Fragment key={d.type}>
            <Route path={d.path} element={<InvDocList key={d.type} type={d.type} />} />
            <Route path={`${d.path}/new`} element={<InvDocForm key={d.type} type={d.type} />} />
            <Route path={`${d.path}/:docNum`} element={<InvDocView key={d.type} type={d.type} />} />
          </Fragment>
        ))}
        <Route path={PATHS.Batches} element={<Batches />} />

        <Route path={PATHS.BOM} element={<BOM />} />
        <Route path={PATHS.ProductionOrders} element={<ProductionOrders />} />
        <Route path={PATHS.ProductionOrder} element={<ProductionOrderNew />} />
        <Route path={`${PATHS.ProductionOrders}/:docNum`} element={<ProductionOrder />} />

        <Route path={PATHS.GLAccounts} element={<GLAccounts />} />
        <Route path={PATHS.Vehicles} element={<Vehicles />} />
        <Route path={PATHS.FixedAssets} element={<FixedAssets />} />
        <Route path={PATHS.JournalEntries} element={<JournalEntries />} />
        <Route path={PATHS.JournalEntry} element={<JournalEntry />} />
        <Route path={`${PATHS.JournalEntries}/:number`} element={<JournalEntryView />} />
        <Route path={PATHS.PostingPeriods} element={<PostingPeriods />} />

        <Route path={PATHS.BusinessPartners} element={<BusinessPartners />} />
        <Route path={PATHS.BusinessPartner} element={<BusinessPartner />} />
        <Route path={`${PATHS.BusinessPartners}/:code`} element={<BusinessPartner />} />
        <Route path={PATHS.Customers} element={<Customers />} />
        <Route path={PATHS.Items} element={<Items />} />

        <Route path="/reports" element={<Navigate to={PATHS.Reports} replace />} />
        <Route path="/reports/:view" element={<Reports />} />

        <Route path={PATHS.Users} element={<Users />} />
        <Route path={`${PATHS.Users}/:userName`} element={<UserForm />} />
        <Route path={PATHS.Audit} element={<Audit />} />
        <Route path={PATHS.Companies} element={<Companies />} />

        <Route path="*" element={<Navigate to={PATHS.Main} replace />} />
      </Route>
    </Routes>
  );
}
