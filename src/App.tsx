import { Navigate, Route, Routes, useParams } from "react-router-dom";
import Auth from "./pages/Auth";
import { RequireAuth } from "./features/auth";
import Layout from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import { Home } from "./pages/Home";
import NotFound from "./pages/NotFound";

/** A fresh lecture page per class: its own figures, transcript and server session. */
function ClassPage() {
  const { classId = "" } = useParams();
  return <Home key={classId} />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Auth />} />
        {/* After sign-in: pick a class on the dashboard, then its lecture page. */}
        <Route
          path="dashboard"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />
        <Route
          path="class/:classId"
          element={
            <RequireAuth>
              <ClassPage />
            </RequireAuth>
          }
        />
        {/* Old links to the single-page app land on the dashboard. */}
        <Route path="home" element={<Navigate to="/dashboard" replace />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
