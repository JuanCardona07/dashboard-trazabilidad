import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";

import ProtectedRoute from "./components/ProtectedRoute";
import Navbar from "./components/Navbar";

import Login from "./pages/Login";
import Projects from "./pages/Projects";
import Matrix from "./pages/Matrix";
import Requirements from "./pages/Requirements";
import Tests from "./pages/Tests";
import Reports from "./pages/Reports";
import Coverage from "./pages/Coverage";
import VerifyEmail from "./pages/VerifyEmail";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";
import Activity from "./pages/Activity";

function ProtectedLayout() {
  return (
    <>
      <Navbar />
      <Outlet />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Públicas */}
            <Route path="/login" element={<Login />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* Protegidas */}
            <Route element={<ProtectedRoute />}>
              <Route element={<ProtectedLayout />}>
                <Route path="/" element={<Navigate to="/projects" replace />} />
                <Route path="/projects" element={<Projects />} />
                <Route path="/projects/:id/matrix" element={<Matrix />} />
                <Route
                  path="/projects/:id/requirements"
                  element={<Requirements />}
                />
                <Route path="/projects/:id/tests" element={<Tests />} />
                <Route path="/projects/:id/reports" element={<Reports />} />
                <Route path="/projects/:id/coverage" element={<Coverage />} />
                <Route path="/projects/:id/activity" element={<Activity />} />
              </Route>
            </Route>

            {/* 404 */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
