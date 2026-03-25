import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './contexts/AuthContext';
import { useTelemetry } from './hooks/useTelemetry';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import Dashboard from './pages/Dashboard';
import SimulatorPage from './pages/SimulatorPage';
import Tracker from './pages/Tracker';
import OfflineBanner from './components/OfflineBanner';
import ChatCoach from './components/ChatCoach';

// Wrapper component to use hooks inside AuthProvider context
function AppContent() {
  useTelemetry();

  return (
    <>
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            borderRadius: '8px',
            background: '#0F1120',
            color: '#E8EAF6',
            border: '1px solid rgba(0,245,228,0.15)',
            fontFamily: "'Inter', system-ui, sans-serif",
            fontSize: '13px',
          },
          error: {
            style: {
              background: '#0F1120',
              border: '1px solid rgba(255,69,103,0.4)',
            },
          },
          success: {
            style: {
              background: '#0F1120',
              border: '1px solid rgba(57,255,111,0.4)',
            },
          },
        }}
      />
      <OfflineBanner />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<LoginPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/simulator"
          element={
            <ProtectedRoute>
              <SimulatorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tracker"
          element={
            <ProtectedRoute>
              <Tracker />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      <ChatCoach />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}
